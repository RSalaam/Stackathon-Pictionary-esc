var SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

var guesses = document.getElementById("guess"); //Empty div, will add to it once start button clicked

var testBtn = document.getElementById("start-button");
var retryBtn = document.getElementById("retry-button");
var newGameBtn = document.getElementById("new-game-button")
var activeRecognition = null;
var roundActive = false;
var pendingInterimTimer = null;
var pendingInterimTranscript = "";

function clearPendingInterim() {
  clearTimeout(pendingInterimTimer);
  pendingInterimTimer = null;
  pendingInterimTranscript = "";
}

function showIncorrectGuess(spokenWord) {
  guesses.textContent = `"${spokenWord}" is incorrect, but keep trying!`;
  guesses.style.backgroundColor = "rgba(243, 8, 8, 0.4)";
  retryBtn.style.display = "none";
}

function stopRecognition() {
  clearPendingInterim();
  var recognition = activeRecognition;
  activeRecognition = null;
  if (recognition) {
    recognition.stop();
  }
}

function speech() {
  if (!SpeechRecognition) {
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

  var recognition = new SpeechRecognition(); 
  activeRecognition = recognition;
  recognition.continuous = false;
  recognition.lang = "en-US"; //Sets the language
  recognition.interimResults = true;
  recognition.maxAlternatives = 5;

  recognition.onresult = function (event) {
    if (activeRecognition !== recognition || !roundActive) {
      return;
    }

    var firstResult = event.resultIndex || 0;
    for (var index = firstResult; index < event.results.length; index += 1) {
      var alternatives = event.results[index];
      for (var alternativeIndex = 0; alternativeIndex < alternatives.length; alternativeIndex += 1) {
        var result = alternatives[alternativeIndex];
        var spokenWord = result.transcript.trim().replace(/[.!?]+$/, "");
        var speechResult = spokenWord.toLocaleLowerCase();

        if (speechResult === normalizedAnswer) {
          window.pauseDrawingSequence();
          guesses.textContent = `"${spokenWord}" is right!`;
          guesses.style.backgroundColor = "rgba(21, 228, 73, 0.3)";
          newGameBtn.style.display = "block";
          retryBtn.style.display = "none";
          clearInterval(downloadTimer);
          roundActive = false;
          stopRecognition();
          testBtn.disabled = true;
          return;
        }
      }

      if (!event.results[index].isFinal) {
        var interimTranscript = alternatives[0].transcript
          .trim()
          .replace(/[.!?]+$/, "");
        if (!interimTranscript || interimTranscript === pendingInterimTranscript) {
          continue;
        }

        clearPendingInterim();
        pendingInterimTranscript = interimTranscript;
        pendingInterimTimer = setTimeout(function () {
          if (
            activeRecognition !== recognition ||
            !roundActive ||
            pendingInterimTranscript !== interimTranscript
          ) {
            return;
          }
          showIncorrectGuess(interimTranscript);
          clearPendingInterim();
        }, 700);
        continue;
      }

      clearPendingInterim();
      var firstTranscript = alternatives[0].transcript.trim().replace(/[.!?]+$/, "");
      showIncorrectGuess(firstTranscript);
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
    if (event.error === "no-speech") {
      if (!pendingInterimTimer) {
        guesses.textContent = "No speech detected. Keep guessing!";
      }
      return;
    }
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
    guesses.textContent = "I couldn't make that out. Keep guessing!";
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
      document.getElementById("countdown").textContent = "Time's up!";
      guesses.textContent = `Aw, the correct word was "${test()}"!`;
      guesses.style.backgroundColor = "rgba(243, 8, 8, 0.4)";
      retryBtn.style.display = "none";
      newGameBtn.style.display = "block";
      testBtn.disabled = true;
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
  if (!SpeechRecognition) {
    speech();
    return;
  }
  testBtn.style.display = "none";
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

document.getElementById("new-game-button").onclick = function () {
  window.location.reload();
};
