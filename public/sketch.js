let currentDrawings = [];
let currentWord = null;
let currentDrawingIndex = 0;
let drawingInterval = null;
let drawingRequestId = 0;

function setup() {
  createCanvas(400, 400).parent('drawings');
  window.loadNewDrawing();
}

function draw() {
  background('rgba(20, 147, 112, 0.2)');
  const currentDrawing = currentDrawings[currentDrawingIndex];
  if (!currentDrawing) {
    return;
  }

  for (const path of currentDrawing) {
    noFill();
    stroke(0);
    strokeWeight(7);
    beginShape();
    for (let i = 0; i < path[0].length; i += 1) {
      vertex(path[0][i], path[1][i]);
    }
    endShape();
  }
}

window.startDrawingSequence = function () {
  window.pauseDrawingSequence();
  if (currentDrawings.length === 0) {
    return;
  }

  currentDrawingIndex = 0;
  drawingInterval = setInterval(() => {
    currentDrawingIndex = (currentDrawingIndex + 1) % currentDrawings.length;
  }, 1000);
};

window.pauseDrawingSequence = function () {
  clearInterval(drawingInterval);
  drawingInterval = null;
};

window.loadNewDrawing = async function () {
  const requestId = ++drawingRequestId;
  const startButton = document.getElementById('start-button');
  const guessMessage = document.getElementById('guess');
  const excludeQuery = currentWord
    ? `?exclude=${encodeURIComponent(currentWord)}`
    : '';

  window.pauseDrawingSequence();
  currentDrawings = [];
  window.setAnswer('');
  startButton.disabled = true;

  try {
    const response = await fetch(`/app${excludeQuery}`);
    if (!response.ok) {
      throw new Error(`Drawing request failed with status ${response.status}`);
    }

    const data = await response.json();
    if (
      typeof data.word !== 'string' ||
      !Array.isArray(data.drawings) ||
      data.drawings.length === 0 ||
      data.drawings.some((drawing) => !Array.isArray(drawing))
    ) {
      throw new Error('The server returned an invalid drawing');
    }
    if (requestId !== drawingRequestId) {
      return;
    }

    currentDrawings = data.drawings;
    currentDrawingIndex = 0;
    currentWord = data.word;
    window.setAnswer(data.word);
    guessMessage.textContent = '';
    startButton.disabled = false;
  } catch (error) {
    if (requestId === drawingRequestId) {
      console.error('Unable to load a drawing:', error);
      guessMessage.textContent = 'Could not load a drawing. Click START to try again.';
      startButton.disabled = false;
    }
  }
};
