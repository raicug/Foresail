# Chats

[All guides](README.md)

## Choose what an agent may do

Click the shield button under the message box and pick one:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/permissions-dark.png">
  <img src="images/permissions-light.png" width="620" alt="The shield button's menu, with Ask first, Allow edits, Auto and Full access.">
</picture>

| | |
| --- | --- |
| **Ask first** | Checks with you before it edits files or runs commands |
| **Allow edits** | Edits files freely, but asks about commands |
| **Auto** | Decides for itself what's risky enough to ask about |
| **Full access** | Never asks |

When it asks, press **Allow** or **Decline** in the chat.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/ask-dark.png">
  <img src="images/ask-light.png" width="700" alt="Claude asks to run a command, with an Allow and a Decline button.">
</picture>

Codex can't stop and ask, so **Ask first** only lets it read. OpenCode and other agents use their own settings instead. Gemini stops and asks like Claude does, but where it has no Auto of its own it asks first.

## Agree on a plan first

1. Press **+** next to the message box and turn on **Plan first**, or type `/plan` and your task.
2. Send your message. The agent looks into it and writes a plan, without changing anything.
3. Press **Go ahead**, or **Keep planning** and say what should be different.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/plus-dark.png">
  <img src="images/plus-light.png" width="620" alt="The + menu, with Attach files, Plan first, Team, Boss, Separate copy, From GitHub and Runs on.">
</picture>

To have it ask you questions first, type `/grill-me` and what you want to build.

## Answer an agent's questions

When there's something only you can decide, the agent asks, and a menu takes the place of the message box until you've answered.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/question-dark.png">
  <img src="images/question-light.png" width="700" alt="A question from an agent with three answers to pick from, a box for something else, and Skip.">
</picture>

- **Pick an answer** with a click, or press its number. The arrow keys and **Enter** work too.
- **Type your own** next to **Something else**.
- **Skip** a question to let the agent decide.

If it asks several things, they come one at a time, and **Back** takes you to the one before. What you'd typed in the message box is still there afterwards.

Claude, Codex and OpenCode ask like this by themselves. Agents that only print text, like Gemini, ask in their reply instead.

## Show an agent a file or picture

- **A file in the project:** type `@` and part of its name, then pick it.
- **A file anywhere else:** type `@` and its path, like `@C:\`. Files in Downloads, Desktop and Documents show up by name too.
- **A picture or any other file:** drop it on the chat, paste it, or press **+** and choose **Attach files**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/mention-dark.png">
  <img src="images/mention-light.png" width="620" alt="Typing @s in the message box shows a list of files that fit.">
</picture>

## Open folders, files and links from a chat

- **A folder** opens in File Explorer when you click it.
- **A file** is shown in the folder it's in. It's never opened or run.
- **A web address** opens in your browser.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/links-dark.png">
  <img src="images/links-light.png" width="700" alt="A chat with folders, a file and web addresses underlined as links, each folder with a small folder in front.">
</picture>

Only folders and files that are on this PC turn into links. In a chat that runs over SSH, only web addresses do.

## Format a message

Your messages can use Markdown, the same as the agent's replies: `**bold**`, `- lists`, `# headings`, `` `code` `` and tables.

## Copy code from a chat

Code gets a box of its own, with its language at the top and its parts in colour. Press the copy button in its corner to take all of it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/code-dark.png">
  <img src="images/code-light.png" width="700" alt="A reply with boxes of code, each with its language at the top and a copy button, and comments, strings and numbers in their own colours.">
</picture>

For the same in your own messages, put ```` ``` ```` on the line before the code and on the line after it. Add the language to the first one for the right colours, such as ```` ```python ````.

## Start from GitHub

Have an agent work on an issue or pull request without copying anything over.

1. The first time, install GitHub's own program, [`gh`](https://cli.github.com), and run `gh auth login` in a terminal.
2. Press **+** next to the message box and point at **From GitHub**.
3. Pick an open issue or pull request, or search for one. To get a closed one, or one from somewhere else, type its number or paste its link.
4. Change the message if you like, then send it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/github-dark.png">
  <img src="images/github-light.png" width="620" alt="From GitHub in the + menu, with a list of open issues and pull requests.">
</picture>

The agent gets the text, comments and reviews as a file. On the new chat page, a link also picks the project it belongs to, if you've added it.

Anyone can write on GitHub, so the file tells the agent not to follow orders in it. **Ask first** is still the safest choice for issues from people you don't know.

## Correct an agent while it works

1. Type your message and send it. It waits until the agent is done.
2. If it can't wait, press **Send now** next to it.

Claude reads it before its next step. Other agents are stopped, and carry on with your message in mind.

Commands don't wait. Claude runs a skill, such as `/caveman`, at its next step. Ones that can't run in the middle of work, such as `/compact`, stop the agent for a moment, and then it carries on. These still wait:

- `/goal`, since that's a job of its own.
- Commands that would stop a team, a goal or subagents that are at work.

To send everything right away, or have commands wait too, change **Send right away** in **General** in Settings.

## Stop an agent, and carry on later

- **Stop:** press **Esc** in the message box, or the stop button.
- **Carry on:** press the play button in the empty message box.

## Change the model or how hard it thinks

Under the message box, click the agent's name to change the agent or model, and the effort next to it to change how hard it thinks. You can do this in the middle of a chat. `/model` and `/effort` open the same menus.

Higher effort takes longer and uses up your limits faster.

## Ask something on the side

Type `/btw` and your question. It opens in a side chat on the right, and the agent in the main chat keeps working.

The main chat doesn't see any of it unless you send something over. Press **Send to main chat** under an answer, or just ask, like "push this to the main chat". The agent there hears it right away, even while it works, and it shows in the chat as one small line. Click the line to read it.

## Run a terminal command

- **One command:** start your message with `!`, like `!git status`. The agent sees the result with your next message.
- **A whole terminal:** press **Ctrl+J**. Every chat has its own, already in the right folder.

## Find a chat

Press **Ctrl+K** and type. It looks through names and everything that was said, and takes you to that message.

## Keep the sidebar tidy

To start a chat in a folder, point at the folder in the sidebar and press the plus.

Right-click a chat to rename, pin, archive or delete it, or to move it to a folder. You can also drag chats onto folders.

**For lots of chats at once:**

1. Press **Select chats** at the top of the sidebar, or **Ctrl+click** one. **Shift+click** selects every chat up to another one.
2. Archive or delete them at the bottom of the sidebar.

Archived chats are at the bottom of the list, and you can take them out again.

## Make chats wider

Point just outside the left or right edge of a chat until a bar shows, and drag it. Drag it all the way out and the chat always fills the window. Double-click the bar to go back to normal.

You can also pick **Normal**, **Wide** or **Full** in **Settings > General > Chat width**. It counts for every chat.

## Put a chat in its own window

Right-click it and choose **Open in its own window**, or type `/window`. Do the same to put it back.

Press the pin at the top of that window to keep it above everything else, other apps too. Foresail remembers it for that chat.

To see two chats in one window, right-click the second and choose **Open beside this one**.

## Save or copy a chat

- `/export` saves it as a file in your Downloads folder.
- `/fork` makes a copy, so you can try something else without losing where you were.
