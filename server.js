const express = require('express');
const https = require('https');
const path = require('path');
const crypto = require('crypto');

const app = express();
const port = 3000;
const categoriesUrl =
  'https://raw.githubusercontent.com/googlecreativelab/quickdraw-dataset/master/categories.txt';
const drawingsBaseUrl =
  'https://storage.googleapis.com/quickdraw_dataset/full/simplified/';
const sampleSize = 1024 * 1024;
const samplesPerRound = 20;
const requestTimeout = 15000;
const sessionLifetime = 30 * 60 * 1000;
const fileSizes = new Map();
const gameSessions = new Map();
let categoriesPromise;

const profanityHashes = new Set([
  0x9ad9074a, 0x3272efda, 0x92a4ff90, 0x81602170,
  0x91b887d3, 0x37c91463, 0xd8a26d36, 0x82405e59,
  0x7c9ae63f, 0xdbafbd1d, 0x6537d094, 0x121e4e57,
  0xe6774d4a, 0x921470db, 0x8814611d, 0xa615602a,
  0x893dcdb6, 0x06ce90bb,
  0x1c7177e6, 0xe8e7a15a, 0x63cfa4ff, 0x021aeb20,
  0x21b3f221, 0x35fff628, 0xa856eb33, 0x40d455c0,
  0xcf5447f4, 0x8c18b6fb, 0x6cd5e87b, 0xa49a9c69,
  0xb99bf986, 0x01aec580
]);

function normalizeSpeechText(text) {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function hashSpeechWord(word) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < word.length; index += 1) {
    hash ^= word.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function containsProfanity(text) {
  return normalizeSpeechText(text)
    .split(' ')
    .some((word) => profanityHashes.has(hashSpeechWord(word)));
}

function requestBuffer(url, { method = 'GET', headers = {}, expectedStatus, maxBytes } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.request(url, { method, headers }, (response) => {
      if (expectedStatus && response.statusCode !== expectedStatus) {
        response.resume();
        reject(
          new Error(
            `Request for ${url} returned ${response.statusCode}; expected ${expectedStatus}`
          )
        );
        return;
      }

      const chunks = [];
      let totalBytes = 0;

      response.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (maxBytes && totalBytes > maxBytes) {
          request.destroy(new Error(`Response from ${url} exceeded ${maxBytes} bytes`));
          return;
        }
        chunks.push(chunk);
      });

      response.on('end', () => {
        resolve({
          headers: response.headers,
          body: Buffer.concat(chunks),
        });
      });
    });

    request.setTimeout(requestTimeout, () => {
      request.destroy(new Error(`Request for ${url} timed out`));
    });
    request.on('error', reject);
    request.end();
  });
}

function getCategories() {
  if (!categoriesPromise) {
    categoriesPromise = requestBuffer(categoriesUrl, {
      expectedStatus: 200,
      maxBytes: 64 * 1024,
    })
      .then(({ body }) => {
        const categories = body
          .toString('utf8')
          .split(/\r?\n/)
          .map((category) => category.trim())
          .filter(Boolean);

        if (categories.length === 0) {
          throw new Error('Quick, Draw! returned an empty category list');
        }
        return categories;
      })
      .catch((error) => {
        categoriesPromise = undefined;
        throw error;
      });
  }

  return categoriesPromise;
}

async function getFileSize(url) {
  if (fileSizes.has(url)) {
    return fileSizes.get(url);
  }

  const { headers } = await requestBuffer(url, {
    method: 'HEAD',
    expectedStatus: 200,
    maxBytes: 1024,
  });
  const size = Number(headers['content-length']);

  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new Error(`Quick, Draw! returned an invalid file size for ${url}`);
  }

  fileSizes.set(url, size);
  return size;
}

async function getRandomDrawings(category) {
  const url = `${drawingsBaseUrl}${encodeURIComponent(category)}.ndjson`;
  const fileSize = await getFileSize(url);
  const rangeSize = Math.min(sampleSize, fileSize);
  const drawings = [];
  const seenDrawingIds = new Set();

  for (let attempt = 0; attempt < 5 && drawings.length < samplesPerRound; attempt += 1) {
    const maxStart = fileSize - rangeSize;
    const start = Math.floor(Math.random() * (maxStart + 1));
    const end = start + rangeSize - 1;
    const { body } = await requestBuffer(url, {
      headers: { Range: `bytes=${start}-${end}` },
      expectedStatus: 206,
      maxBytes: rangeSize,
    });
    const lines = body.toString('utf8').split('\n');

    if (start > 0) {
      lines.shift();
    }
    if (end < fileSize - 1) {
      lines.pop();
    }

    const candidates = lines.filter((line) => line.trim().length > 0);
    if (candidates.length === 0) {
      continue;
    }

    for (let index = candidates.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [candidates[index], candidates[randomIndex]] = [
        candidates[randomIndex],
        candidates[index],
      ];
    }

    for (const line of candidates) {
      if (drawings.length === samplesPerRound) {
        break;
      }

      const drawing = JSON.parse(line);
      if (
        drawing.word !== category ||
        !Array.isArray(drawing.drawing) ||
        drawing.key_id === undefined
      ) {
        throw new Error(`Quick, Draw! returned an invalid drawing for "${category}"`);
      }

      const drawingId = String(drawing.key_id);
      if (!seenDrawingIds.has(drawingId)) {
        seenDrawingIds.add(drawingId);
        drawings.push(drawing.drawing);
      }
    }
  }

  if (drawings.length !== samplesPerRound) {
    throw new Error(`Could not find ${samplesPerRound} unique drawings for "${category}"`);
  }
  return drawings;
}

app.use('/libraries', express.static(path.join(__dirname, 'libraries')));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json({ limit: '8kb' }));

app.get('/app', async (req, res, next) => {
  try {
    const categories = await getCategories();
    const excludedCategory =
      typeof req.query.exclude === 'string' ? req.query.exclude : '';
    const availableCategories = categories.filter(
      (category) => category !== excludedCategory
    );
    const category =
      availableCategories[Math.floor(Math.random() * availableCategories.length)];
    const drawings = await getRandomDrawings(category);
    const sessionId = crypto.randomBytes(24).toString('hex');
    gameSessions.set(sessionId, {
      answer: normalizeSpeechText(category),
      expiresAt: Date.now() + sessionLifetime,
    });

    res.json({ sessionId, drawings });
  } catch (error) {
    next(error);
  }
});

app.post('/guess', (req, res) => {
  if (
    typeof req.body !== 'object' ||
    req.body === null ||
    typeof req.body.sessionId !== 'string' ||
    typeof req.body.transcript !== 'string'
  ) {
    res.status(400).json({ error: 'Invalid guess request.' });
    return;
  }

  if (req.body.transcript.length > 500) {
    res.status(400).json({ error: 'Guess is too long.' });
    return;
  }

  const session = gameSessions.get(req.body.sessionId);
  if (!session || session.expiresAt <= Date.now()) {
    if (session) {
      gameSessions.delete(req.body.sessionId);
    }
    res.status(404).json({ error: 'Game session has expired.' });
    return;
  }

  if (containsProfanity(req.body.transcript)) {
    res.json({ accepted: false, reason: 'profanity' });
    return;
  }

  const normalizedGuess = normalizeSpeechText(req.body.transcript);
  const correct = normalizedGuess !== '' &&
    ` ${normalizedGuess} `.includes(` ${session.answer} `);
  if (correct) {
    gameSessions.delete(req.body.sessionId);
  }
  res.json({ accepted: true, correct });
});

setInterval(() => {
  const now = Date.now();
  for (const [sessionId, session] of gameSessions) {
    if (session.expiresAt <= now) {
      gameSessions.delete(sessionId);
    }
  }
}, 60 * 1000);

app.use((error, req, res, next) => {
  console.error('Unable to fetch a Quick, Draw! drawing:', error);
  if (res.headersSent) {
    next(error);
    return;
  }
  res.status(502).json({ error: 'Unable to fetch a drawing right now.' });
});

app.listen(port, () => {
  console.log(`Listening on port ${port}. Take a look!`);
});
