# Goals and checks

[All guides](README.md)

## Keep an agent going until it's done

Type `/goal` and what "done" looks like:

> /goal every test passes and the settings page works on a phone

The agent keeps going until it's finished and has checked its work. `/goal stop` ends it early.

A goal can use a lot of your limits. Set **Longest goal** and **Goal token limit** in **General** in Settings before you leave one alone.

## Run your tests by themselves

Foresail can run your tests whenever an agent has changed files. If they pass, that costs no tokens. If they fail, the agent only gets the errors to fix.

1. Press **Ctrl+,** and open **Checks**.
2. Pick the project and type its test command, such as `npm test`. If Foresail knows it already, press **Use**.
3. Under **If they fail**, choose how often the agent may try to fix it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/checks-dark.png">
  <img src="images/checks-light.png" width="700" alt="The Checks page in Settings, with npm test as the project's command.">
</picture>

A [goal](#keep-an-agent-going-until-its-done) doesn't end until these pass.

## Have GitHub's failed checks fixed

When GitHub's checks fail on a pull request a chat opened, the agent can get the errors, fix them and push again. Nothing is ever merged.

1. Install GitHub's own program, [`gh`](https://cli.github.com), and run `gh auth login` in a terminal.
2. Have the agent open the pull request with `/pr`.
3. The chat shows how the checks are doing. If they fail and nothing happens, press **Fix them**.

To change how often it tries, press **Ctrl+,**, open **Checks** and look for **If GitHub's checks fail**.

## Send a message every so often

Type `/loop`, how often, and the message. Use `s`, `m` or `h`:

> /loop 5m check if the build is done

It skips a turn if the agent is still busy. `/loop stop` ends it, and so does closing Foresail.

## Hear when a chat is done

Foresail makes a short sound when a chat finishes, fails or asks you something. You hear it even while you're in the app. When you're not, Windows shows an alert too.

To turn the sound off, press **Ctrl+,** and turn off **Play a sound** in **General**. The alerts still show, without a sound.

## Keep agents running with the window closed

1. Press **Ctrl+,** and turn on **Keep running when closed** in **General**.
2. Close the window. Foresail stays in the tray next to the clock, and agents carry on.

To really quit, right-click its icon there.
