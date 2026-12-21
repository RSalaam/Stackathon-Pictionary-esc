var SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;
var SpeechGrammarList =
  window.SpeechGrammarList || window.webkitSpeechGrammarList;

var guesses = document.getElementById("guess"); //Empty div, will add to it once start button clicked

var testBtn = document.getElementById("start-button");
var retryBtn = document.getElementById("retry-button");
var newGameBtn = document.getElementById("new-game-button")
var activeRecognition = null;
var roundActive = false;

function stopRecognition() {
  var recognition = activeRecognition;
  activeRecognition = null;
  if (recognition) {
    recognition.stop();
  }
}

function speech() {
  if (!SpeechRecognition || !SpeechGrammarList) {
    guesses.textContent = "Speech recognition is not supported in this browser.";
    return;
  }

  var answer = test();
  if (!answer) {
    guesses.textContent = "The drawing is still loading. Please try again.";
    return;
  }

  stopRecognition();
  testBtn.disabled = true; //Disables START! button when speech recognition begins

  guesses.innerHTML = "Waiting for your response...."; //Blank div in HTML file
  var normalizedAnswer = answer.toLocaleLowerCase();

  var grammar = "#JSGF V1.0; grammar phrase; public <phrase> = " + answer + ";";//1) Grammar format, 2) Sets grammar on the phrase you're looking for, 3) Sets alternative, acceptable answers

  var recognition = new SpeechRecognition(); 
  activeRecognition = recognition;
  var speechRecognitionList = new SpeechGrammarList();
  speechRecognitionList.addFromString(grammar, 1); //Adds grammar to a SpeechGrammarList object, and sets "importance" of our grammar vs other grammars in the list (0 to 1)
  recognition.grammars = speechRecognitionList; //sets the recognition to our defined grammar
  recognition.continuous = true;
  recognition.lang = "en-US"; //Sets the language
  recognition.interimResults = false; //Setting this to false stopped "incorrect" message from being rendered prematuraly before "correct" message.
  recognition.maxAlternatives = 1; //If speech not recognized, provide alternatives to choose from

  recognition.onresult = function (event) {
    var firstResult = event.resultIndex || 0;
    for (var index = firstResult; index < event.results.length; index += 1) {
      if (!event.results[index].isFinal) {
        continue;
      }

      var result = event.results[index][0];
      var speechResult = result.transcript
        .trim()
        .toLocaleLowerCase()
        .replace(/[.!?]+$/, "");
      if (speechResult === normalizedAnswer) {
        window.pauseDrawingSequence();
        guesses.innerHTML = "Correct!!! Great job!";
        guesses.style.backgroundColor = "rgba(21, 228, 73, 0.3)";
        newGameBtn.style.display = "block";
        retryBtn.style.display = "none";
        clearInterval(downloadTimer);
        roundActive = false;
        stopRecognition();
        testBtn.disabled = true;
        return;
      }

      guesses.innerHTML = "Not quite. Keep guessing!";
      guesses.style.backgroundColor = "rgba(243, 8, 8, 0.4)";
      retryBtn.style.display = "none";
      console.log("Confidence: " + result.confidence);
    }
  };

  recognition.onspeechend = function () {
    testBtn.disabled = roundActive || newGameBtn.style.display === "block";
  };

  //BELOW are best practices to ensure that the program is working...
  recognition.onaudiostart = function (event) {
    console.log("SpeechRecognition.onaudiostart");
  };

  recognition.onaudioend = function (event) {
    //Fired when the user agent has finished capturing audio.
    console.log("SpeechRecognition.onaudioend");
  };

  recognition.onend = function (event) {
    if (activeRecognition === recognition && roundActive) {
      try {
        recognition.start();
      } catch (error) {
        activeRecognition = null;
        console.error("Could not resume speech recognition:", error);
        guesses.textContent = "Speech recognition stopped. Click RETRY to continue.";
        retryBtn.style.display = "block";
      }
    } else if (activeRecognition === recognition) {
      activeRecognition = null;
    }
  };

  recognition.onerror = function (event) {
    if (activeRecognition !== recognition) {
      return;
    }
    activeRecognition = null;
    guesses.textContent =
      event.error === "not-allowed"
        ? "Allow microphone access, then try again."
        : "Speech recognition failed. Try again.";
    retryBtn.style.display = "block";
  };

  recognition.onnomatch = function (event) {
    //Fired when the speech recognition service returns a final result with no significant recognition. This may involve some degree of recognition, which doesn't meet or exceed the confidence threshold.
    console.log("SpeechRecognition.onnomatch");
  };

  recognition.onsoundstart = function (event) {
    //Fired when any sound — recognisable speech or not — has been detected.
    console.log("SpeechRecognition.onsoundstart");
  };

  recognition.onsoundend = function (event) {
    //Fired when any sound — recognisable speech or not — has stopped being detected.
    console.log("SpeechRecognition.onsoundend");
  };

  recognition.onspeechstart = function (event) {
    //Fired when sound that is recognised by the speech recognition service as speech has been detected.
    console.log("SpeechRecognition.onspeechstart");
  };
  recognition.onstart = function (event) {
    //Fired when the speech recognition service has begun listening to incoming audio with intent to recognize grammars associated with the current SpeechRecognition.
    console.log("SpeechRecognition.onstart");
  };

  recognition.start();
}

var downloadTimer;

const countdown = () => {
  clearInterval(downloadTimer);
  var timeleft = 20;
  roundActive = true;
  document.getElementById("countdown").textContent =
    `Countdown: ${timeleft} seconds left`;
  downloadTimer = setInterval(function () {
    timeleft -= 1;
    if (timeleft <= 0) {
      clearInterval(downloadTimer);
      roundActive = false;
      window.pauseDrawingSequence();
      stopRecognition();
      window.alert(`Time is Up! The correct answer was ${test()}!`);
      startNewGame();
    } else {
      document.getElementById("countdown").textContent =
        `Countdown: ${timeleft} seconds left`;
    }
  }, 1000);
}

testBtn.addEventListener("click", function () {
  if (!test()) {
    window.loadNewDrawing();
    return;
  }
  if (!SpeechRecognition || !SpeechGrammarList) {
    speech();
    return;
  }
  document.getElementById("blocker").className = "hidden";
  guesses.textContent = "";
  guesses.style.backgroundColor = "";
  countdown();
  window.startDrawingSequence();
  speech();
});

document.getElementById("retry-button").onclick = function (event) {
  retryBtn.style.display = "none";
  guesses.textContent = "";
  guesses.style.backgroundColor = "";
  speech();
};

function startNewGame() {
  clearInterval(downloadTimer);
  window.pauseDrawingSequence();
  stopRecognition();
  roundActive = false;
  testBtn.disabled = false;
  retryBtn.style.display = "none";
  newGameBtn.style.display = "none";
  guesses.textContent = "";
  guesses.style.backgroundColor = "";
  document.getElementById("countdown").textContent = "";
  document.getElementById("blocker").className = "";
  window.loadNewDrawing();
}

document.getElementById("new-game-button").onclick = startNewGame;
