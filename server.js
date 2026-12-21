const express = require('express');
const https = require('https');
const path = require('path');

const app = express();
const port = 3000;
const categoriesUrl =
  'https://raw.githubusercontent.com/googlecreativelab/quickdraw-dataset/master/categories.txt';
const drawingsBaseUrl =
  'https://storage.googleapis.com/quickdraw_dataset/full/simplified/';
const sampleSize = 1024 * 1024;
const samplesPerRound = 20;
const requestTimeout = 15000;
const fileSizes = new Map();
let categoriesPromise;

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

    res.json({ word: category, drawings });
  } catch (error) {
    next(error);
  }
});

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
