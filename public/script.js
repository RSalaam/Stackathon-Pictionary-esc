var SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

var guesses = document.getElementById("guess"); //Empty div, will add to it once start button clicked

var testBtn = document.getElementById("start-button");
var retryBtn = document.getElementById("retry-button");
var newGameBtn = document.getElementById("new-game-button")
var activeRecognition = null;
var roundActive = false;
var roundStarted = false;
var pendingInterimTimer = null;
var pendingInterimTranscript = "";
var speechFeedbackTimer = null;
var transcriptFeedbackTimer = null;
var drawingContainer = document.getElementById("overlay");
var profanityHashes = new Set([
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
var regionalSpellingGroups = [
  ["ax", "axe"],
  ["amoeba", "ameba"],
  ["anemia", "anaemia"],
  ["donut", "doughnut"],
  ["airplane", "aeroplane"],
  ["aluminum", "aluminium"],
  ["check", "cheque"],
  ["chili", "chilli"],
  ["cozy", "cosy"],
  ["curb", "kerb"],
  ["defense", "defence"],
  ["diarrhea", "diarrhoea"],
  ["draft", "draught"],
  ["edema", "oedema"],
  ["enroll", "enrol"],
  ["fetus", "foetus"],
  ["gray", "grey"],
  ["jewelry", "jewellery"],
  ["leukemia", "leukaemia"],
  ["license", "licence"],
  ["maneuver", "manoeuvre"],
  ["mold", "mould"],
  ["mustache", "moustache"],
  ["offense", "offence"],
  ["omelet", "omelette"],
  ["pajamas", "pyjamas"],
  ["plow", "plough"],
  ["practice", "practise"],
  ["pretense", "pretence"],
  ["skeptic", "sceptic"],
  ["sulfur", "sulphur"],
  ["tire", "tyre"],
  ["orthopedic", "orthopaedic"],
  ["whiskey", "whisky"],
  ["yogurt", "yoghurt"],
  ["pajama", "pyjama"],
  ["aesthetic", "esthetic"],
  ["encyclopedia", "encyclopaedia"],
  ["traveling", "travelling"],
  ["traveled", "travelled"],
  ["canceled", "cancelled"],
  ["canceling", "cancelling"],
  ["labeled", "labelled"],
  ["labeling", "labelling"],
  ["modeled", "modelled"],
  ["modeling", "modelling"],
  ["judgment", "judgement"],
  ["enrollment", "enrolment"],
  ["aging", "ageing"]
];
var regionalSpellingAliases = new Map();
regionalSpellingGroups.forEach(function (group) {
  group.forEach(function (variant) {
    regionalSpellingAliases.set(variant, group[0]);
  });
});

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

function normalizeSpeechText(text) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function speechContainsAnswer(transcript, answer) {
  var normalizedTranscript = normalizeRegionalSpelling(transcript);
  var normalizedAnswer = normalizeRegionalSpelling(answer);
  return normalizedAnswer !== "" &&
    (` ${normalizedTranscript} `).includes(` ${normalizedAnswer} `);
}

function normalizeRegionalSpelling(text) {
  return normalizeSpeechText(text)
    .split(" ")
    .map(function (word) {
      var alias = regionalSpellingAliases.get(word);
      if (alias) {
        return alias;
      }

      if (
        word.endsWith("our") &&
        ["our", "four", "hour", "pour", "sour", "tour"].indexOf(word) === -1
      ) {
        word = word.replace(/our$/, "or");
      }

      return word
        .replace(/re$/, "er")
        .replace(/ise$/, "ize")
        .replace(/yse$/, "yze")
        .replace(/ogue$/, "og")
        .replace(/mme$/, "m");
    })
    .join(" ");
}

function hashSpeechWord(word) {
  var hash = 0x811c9dc5;
  for (var index = 0; index < word.length; index += 1) {
    hash ^= word.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function containsProfanity(transcript) {
  return normalizeSpeechText(transcript)
    .split(" ")
    .some(function (word) {
      return profanityHashes.has(hashSpeechWord(word));
    });
}

function showSpeechDetectedFeedback() {
  drawingContainer.classList.add("speech-detected");
  clearTimeout(speechFeedbackTimer);
  speechFeedbackTimer = setTimeout(function () {
    drawingContainer.classList.remove("speech-detected");
    speechFeedbackTimer = null;
  }, 250);
}

function scheduleNoTranscriptFeedback(recognition, transcriptReceived) {
  clearTimeout(transcriptFeedbackTimer);
  transcriptFeedbackTimer = setTimeout(function () {
    if (
      activeRecognition === recognition &&
      roundActive &&
      !transcriptReceived()
    ) {
      guesses.textContent = "Couldn't make out that word. Try again!";
    }
    transcriptFeedbackTimer = null;
  }, 1500);
}

function stopRecognition() {
  clearPendingInterim();
  clearTimeout(transcriptFeedbackTimer);
  transcriptFeedbackTimer = null;
  var recognition = activeRecognition;
  activeRecognition = null;
  if (recognition) {
    recognition.stop();
  }
}

function speech(onListening) {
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

  guesses.textContent = "Starting microphone...";

  var recognition = new SpeechRecognition(); 
  activeRecognition = recognition;
  var recognitionStarted = false;
  var transcriptReceived = false;
  recognition.continuous = true;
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
      var safeTranscripts = [];
      for (var alternativeIndex = 0; alternativeIndex < alternatives.length; alternativeIndex += 1) {
        var result = alternatives[alternativeIndex];
        var spokenWord = result.transcript.trim().replace(/[.,!?;:]+$/, "");

        if (spokenWord) {
          transcriptReceived = true;
          clearTimeout(transcriptFeedbackTimer);
          transcriptFeedbackTimer = null;
          showSpeechDetectedFeedback();
        }

        if (!spokenWord || containsProfanity(spokenWord)) {
          continue;
        }
        safeTranscripts.push(spokenWord);

        if (speechContainsAnswer(spokenWord, answer)) {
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

      if (safeTranscripts.length === 0) {
        clearPendingInterim();
        continue;
      }

      if (!event.results[index].isFinal) {
        var interimTranscript = safeTranscripts[0];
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
      showIncorrectGuess(safeTranscripts[0]);
    }
  };

  recognition.onspeechend = function () {
    testBtn.disabled = roundActive || newGameBtn.style.display === "block";
    scheduleNoTranscriptFeedback(recognition, function () {
      return transcriptReceived;
    });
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
    if (event.error === "no-speech") {
      if (!roundStarted) {
        activeRecognition = null;
        roundActive = false;
        guesses.textContent = "Speech recognition did not start. Click RETRY to try again.";
        retryBtn.style.display = "block";
        return;
      }
      if (!pendingInterimTimer) {
        guesses.textContent = "No speech detected. Keep guessing!";
      }
      return;
    }
    activeRecognition = null;
    if (!roundStarted) {
      roundActive = false;
    }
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
    transcriptReceived = false;
    scheduleNoTranscriptFeedback(recognition, function () {
      return transcriptReceived;
    });
    showSpeechDetectedFeedback();
    console.log("SpeechRecognition.onsoundstart");
  };

  recognition.onsoundend = function (event) {
    //Fired when any sound — recognisable speech or not — has stopped being detected.
    scheduleNoTranscriptFeedback(recognition, function () {
      return transcriptReceived;
    });
    console.log("SpeechRecognition.onsoundend");
  };

  recognition.onspeechstart = function (event) {
    //Fired when sound that is recognised by the speech recognition service as speech has been detected.
    showSpeechDetectedFeedback();
    console.log("SpeechRecognition.onspeechstart");
  };
  recognition.onstart = function (event) {
    //Fired when the speech recognition service has begun listening to incoming audio with intent to recognize grammars associated with the current SpeechRecognition.
    console.log("SpeechRecognition.onstart");
    if (activeRecognition !== recognition) {
      return;
    }
    if (!recognitionStarted) {
      recognitionStarted = true;
      if (onListening) {
        roundActive = true;
        setTimeout(function () {
          if (activeRecognition === recognition && !roundStarted) {
            onListening();
          }
        }, 600);
      }
    }
  };

  try {
    recognition.start();
  } catch (error) {
    activeRecognition = null;
    if (!roundStarted) {
      roundActive = false;
    }
    console.error("Could not start speech recognition:", error);
    guesses.textContent = "Speech recognition could not start. Click RETRY to try again.";
    retryBtn.style.display = "block";
  }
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
      guesses.textContent = `Aw, the correct answer was "${test()}"!`;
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

function beginRoundWhenListening() {
  if (roundStarted) {
    return;
  }
  roundStarted = true;
  if (guesses.textContent === "Starting microphone...") {
    guesses.textContent = "Listening for your guess!";
  }
  countdown();
  window.startDrawingSequence();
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
  roundStarted = false;
  roundActive = true;
  speech(beginRoundWhenListening);
});

document.getElementById("retry-button").onclick = function (event) {
  retryBtn.style.display = "none";
  guesses.textContent = "";
  guesses.style.backgroundColor = "";
  if (!roundStarted) {
    roundActive = true;
    speech(beginRoundWhenListening);
  } else {
    speech();
  }
};

document.getElementById("new-game-button").onclick = function () {
  window.location.reload();
};
