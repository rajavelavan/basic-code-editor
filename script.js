$(document).ready(function () {
  const $menuButtons = $(".menu-btn");
  const $runBtn = $("#run-btn");
  const $clearConsoleBtn = $("#clear-console-btn");
  const $consoleOutput = $("#console-output");
  const $outputFrame = $("#output-frame");

  // Shared CodeMirror configuration
  const baseEditorConfig = {
    theme: "material-darker",
    lineNumbers: true,
    tabSize: 2,
    indentUnit: 2,
    autoCloseBrackets: true,
    matchBrackets: true,
    gutters: ["CodeMirror-linenumbers", "CodeMirror-lint-markers"]
  };

  // HTMLHint rules with doctype-first enabled for full HTML documents
  const htmlLintRules = {
    "tagname-lowercase": true,
    "attr-lowercase": true,
    "attr-value-double-quotes": true,
    "doctype-first": true,
    "tag-pair": true,
    "spec-char-escape": true,
    "id-unique": true,
    "src-not-empty": true,
    "attr-no-duplication": true
  };

  function fallbackHtmlLint(text) {
    const errors = [];
    const trimmed = text.trim();
    if (trimmed && !/^<!doctype\s+html>/i.test(trimmed)) {
      errors.push({
        from: CodeMirror.Pos(0, 0),
        to: CodeMirror.Pos(0, Math.max(1, (text.split("\n")[0] || "").length)),
        message: "Doctype must be declared first (<!DOCTYPE html>).",
        severity: "error"
      });
    }
    const voidTags = new Set([
      "area", "base", "br", "col", "embed", "hr", "img", "input",
      "link", "meta", "param", "source", "track", "wbr"
    ]);
    const stack = [];
    const lines = text.split("\n");

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      let i = 0;
      while (i < line.length) {
        if (line[i] === "<") {
          // Skip HTML comments
          if (line.slice(i, i + 4) === "<!--") {
            const closeComment = line.indexOf("-->", i + 4);
            i = closeComment === -1 ? line.length : closeComment + 3;
            continue;
          }
          const closeIdx = line.indexOf(">", i + 1);
          if (closeIdx === -1) {
            errors.push({
              from: CodeMirror.Pos(lineIdx, i),
              to: CodeMirror.Pos(lineIdx, line.length),
              message: "Unclosed HTML tag (missing '>').",
              severity: "error"
            });
            break;
          }
          const tagContent = line.slice(i + 1, closeIdx).trim();
          if (tagContent && !tagContent.startsWith("!")) {
            const isClosing = tagContent.startsWith("/");
            const isSelfClosing = tagContent.endsWith("/");
            const tagNameMatch = tagContent.replace(/^\/+/, "").match(/^([a-zA-Z0-9-]+)/);
            if (tagNameMatch) {
              const tagName = tagNameMatch[1].toLowerCase();
              if (isClosing) {
                if (stack.length === 0) {
                  errors.push({
                    from: CodeMirror.Pos(lineIdx, i),
                    to: CodeMirror.Pos(lineIdx, closeIdx + 1),
                    message: "Unexpected closing tag </" + tagName + ">.",
                    severity: "error"
                  });
                } else {
                  const top = stack[stack.length - 1];
                  if (top.tag !== tagName) {
                    errors.push({
                      from: CodeMirror.Pos(lineIdx, i),
                      to: CodeMirror.Pos(lineIdx, closeIdx + 1),
                      message: "Mismatched closing tag </" + tagName + ">; expected </" + top.tag + ">.",
                      severity: "error"
                    });
                  } else {
                    stack.pop();
                  }
                }
              } else if (!isSelfClosing && !voidTags.has(tagName)) {
                stack.push({ tag: tagName, line: lineIdx, ch: i, endCh: closeIdx + 1 });
              }
            }
          }
          i = closeIdx + 1;
        } else {
          i++;
        }
      }
    }

    stack.forEach(function (unclosed) {
      errors.push({
        from: CodeMirror.Pos(unclosed.line, unclosed.ch),
        to: CodeMirror.Pos(unclosed.line, unclosed.endCh),
        message: "Unclosed tag <" + unclosed.tag + ">.",
        severity: "error"
      });
    });

    return errors;
  }

  function lintHtml(text) {
    const linter =
      window.HTMLHint && typeof window.HTMLHint.verify === "function"
        ? window.HTMLHint
        : window.HTMLHint && window.HTMLHint.HTMLHint
          ? window.HTMLHint.HTMLHint
          : null;

    if (!linter) {
      return fallbackHtmlLint(text);
    }

    return linter.verify(text, htmlLintRules).map(function (err) {
      const line = Math.max(0, err.line - 1);
      const col = Math.max(0, err.col - 1);
      return {
        from: CodeMirror.Pos(line, col),
        to: CodeMirror.Pos(line, col + 1),
        message: err.message,
        severity: err.type === "warning" ? "warning" : "error"
      };
    });
  }

  // Initialize CodeMirror for HTML, CSS, and JavaScript
  const htmlEditor = CodeMirror.fromTextArea(document.getElementById("html-code"), {
    ...baseEditorConfig,
    mode: "htmlmixed",
    autoCloseTags: true,
    lint: {
      getAnnotations: lintHtml
    }
  });

  const cssEditor = CodeMirror.fromTextArea(document.getElementById("css-code"), {
    ...baseEditorConfig,
    mode: "css",
    lint: true
  });

  const jsEditor = CodeMirror.fromTextArea(document.getElementById("js-code"), {
    ...baseEditorConfig,
    mode: "javascript",
    lint: {
      esversion: 11
    }
  });

  const editors = {
    html: htmlEditor,
    css: cssEditor,
    js: jsEditor
  };

  function refreshVisibleEditors() {
    Object.keys(editors).forEach(function (key) {
      if ($("#panel-" + key).hasClass("active")) {
        editors[key].refresh();
      }
    });
  }

  // Toggle panels when header menu buttons are clicked
  $menuButtons.on("click", function () {
    const panelName = $(this).data("panel");
    const $targetPanel = $("#panel-" + panelName);

    $(this).toggleClass("active");
    $targetPanel.toggleClass("active");

    refreshVisibleEditors();
  });

  // Append a formatted message to the Console panel
  function appendConsoleEntry(level, messages) {
    const $entry = $("<div>").addClass("console-entry").addClass(level);
    const $prefix = $("<span>")
      .addClass("console-prefix")
      .text("[" + level.toUpperCase() + "]");

    const text = Array.isArray(messages) ? messages.join(" ") : String(messages);
    const $content = $("<span>").text(text);

    $entry.append($prefix).append($content);
    $consoleOutput.append($entry);

    // Auto-scroll console to the latest entry
    $consoleOutput.scrollTop($consoleOutput[0].scrollHeight);
  }

  // Listen for console messages posted from the Output iframe
  $(window).on("message", function (event) {
    const data = event.originalEvent.data;
    if (data && data.source === "code-editor-console") {
      appendConsoleEntry(data.level, data.args);
    }
  });

  // Build and run the HTML, CSS, and JS inside the Output iframe
  function runCode() {
    const htmlCode = htmlEditor.getValue();
    const cssCode = cssEditor.getValue();
    // Escape closing </script> tags inside user JS so the outer tag stays intact
    const jsCode = jsEditor.getValue().replace(/<\/script>/gi, "<\\/script>");

    $consoleOutput.empty();

    const consoleBridgeScript = `
      <script>
        (function () {
          function formatArg(arg) {
            if (arg === null) return "null";
            if (arg === undefined) return "undefined";
            if (typeof arg === "object") {
              try {
                return JSON.stringify(arg);
              } catch (e) {
                return String(arg);
              }
            }
            return String(arg);
          }

          function send(level, args) {
            window.parent.postMessage({
              source: "code-editor-console",
              level: level,
              args: Array.prototype.slice.call(args).map(formatArg)
            }, "*");
          }

          ["log", "info", "warn", "error"].forEach(function (level) {
            const original = console[level];
            console[level] = function () {
              send(level, arguments);
              if (original) {
                original.apply(console, arguments);
              }
            };
          });

          window.addEventListener("error", function (event) {
            send("error", [event.message + " (line " + event.lineno + ")"]);
          });

          window.addEventListener("unhandledrejection", function (event) {
            send("error", ["Unhandled Promise Rejection:", event.reason]);
          });
        })();
      <\/script>
    `;

    const headInjection = `<style>${cssCode}</style>\n${consoleBridgeScript}`;
    const bodyInjection = `<script>
    try {
      ${jsCode}
    } catch (err) {
      console.error(err.name + ": " + err.message);
    }
  <\/script>`;

    let fullDocument = htmlCode;

    if (/<\/head>/i.test(fullDocument)) {
      fullDocument = fullDocument.replace(/<\/head>/i, headInjection + "\n</head>");
    } else {
      fullDocument = headInjection + "\n" + fullDocument;
    }

    if (/<\/body>/i.test(fullDocument)) {
      fullDocument = fullDocument.replace(/<\/body>/i, bodyInjection + "\n</body>");
    } else {
      fullDocument = fullDocument + "\n" + bodyInjection;
    }

    $outputFrame.attr("srcdoc", fullDocument);
  }

  // Run button click
  $runBtn.on("click", runCode);

  // Clear console button click
  $clearConsoleBtn.on("click", function () {
    $consoleOutput.empty();
  });

  // Run initial starter code on page load
  runCode();
});
