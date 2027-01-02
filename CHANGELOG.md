# What's new

## 0.47.0 (2027-01-02)

- Foresail makes a short sound when a chat finishes, fails or asks you something, even while you're in the app. It takes the place of the usual Windows alert sound. You can turn it off with Play a sound, in General in Settings

## 0.46.2 (2027-01-01)

- The window no longer stops being movable after Foresail has been open for a while. One quick click on the top bar could be enough to stop it until you restarted. Chats in windows of their own had the same problem

## 0.46.1 (2027-01-01)

- The window can be moved by its top bar at any time. Before, it couldn't be while settings, search or another dialog was open, and a long chat name left little of the bar to grab. You can now drag it by the chat's name too

## 0.46.0 (2027-01-01)

- Gemini shows its thinking and what it's doing as it works, asks before it does something, remembers the conversation and counts its tokens. Thanks to Trinyxt. It needs a version of agy that has `agy acp`, so update agy if Gemini doesn't start
- The permissions you pick for a chat, and planning only, now count for Gemini too. If agy can't be held to planning, your message isn't sent

## 0.45.1 (2027-01-01)

- Token counts past a thousand million are shown in billions, such as 1.02B, and in trillions after that

## 0.45.0 (2027-01-01)

- Code in chats gets a proper box, with its language at the top, its parts in colour and a copy button that's always there. It works with every theme, and on the phone page too

## 0.44.0 (2026-12-31)

- Web search works with models that aren't Claude, for the chat and its subagents. Services you added mostly can't do it, so every search came back empty. Foresail now searches for them with Exa. You can switch it off under Tools in Settings
- Subagents that go in circles get told. When one of these models opens the same page, reads the same thing or fails the same way three times, Foresail says so with the result
- When a service sends back an empty reply, Foresail asks again by itself, and says so if it stays empty. The chat used to just end after a few seconds with nothing in it
- When one of these models writes JavaScript where a command should go, it runs with Node instead of failing

## 0.43.2 (2026-12-31)

- Side menus, such as From GitHub and Runs on, no longer open on top of each other

## 0.43.1 (2026-12-31)

- The Settings button and the light and dark button in the sidebar have swapped places

## 0.43.0 (2026-12-31)

- When a service fails and the agent tries again, the chat says so: how many times, what went wrong, what the service said, and when the next try is. It used to just say Working
- If you stop a chat while that's going on, the reason stays next to how long it took

## 0.42.0 (2026-12-31)

- A small circle beside the send button fills up as the chat does. Click it to see how much the model can hold, what takes up the space, and a button to shrink the chat
- Long chats now shrink by themselves in time with models from services you added. Before, a model Claude Code didn't know was taken for one that holds a million tokens, so a smaller one could run out first

## 0.41.2 (2026-12-31)

- The Settings menu fits again, and its title and search stay put when the window is too small for all of it

## 0.41.1 (2026-12-31)

- The token counter goes up while an agent works, instead of only when it's done
- Turns you stop are counted with services that only say what a reply took at the end. They counted as nothing before, so long chats could show far too few tokens

## 0.41.0 (2026-12-31)

- Tools work much better with models that aren't Claude. When one gets a tool's name or fields wrong, like `webfetch` or `read_file`, Foresail corrects it before Claude Code or Codex turns it down

## 0.40.0 (2026-12-31)

- See what your agents remember. Type `/memory`, or open Memory in Settings, for what Claude and Codex wrote down about a project, your instruction files and Foresail's notes, all in one place that you can search
- Clear Foresail's notes for one project, or for all of them at once. It asks first. Thanks to Trinyxt
- A skill you run while Claude is working no longer fails with a missing `skill`

## 0.39.0 (2026-12-31)

- Commands you type while an agent works run at once, instead of waiting until it's done. Claude runs skills at its next step
- **Send now** is there for waiting commands too
- **Send right away** in Settings: send everything to a working agent at once, only commands, or nothing

## 0.38.0 (2026-12-31)

- Put a project on GitHub from the changes panel. Pick a name and private or public, and Foresail does the rest. It asks first if there are files that look like they have passwords or keys in them
- Push and pull from the changes panel, which now says how many commits are waiting. If you and someone else changed the same lines, your agent can sort it out
- Clone one of your GitHub repositories, or any link, as a new project from the folder menu

## 0.37.1 (2026-12-31)

- Subagents have a menu of their own on your phone. See all of them in one list, open one to follow every step it takes, and stop it from there

## 0.37.0 (2026-12-31)

- The phone page can do nearly everything the app can. See changes and commit them, open any step to read what it printed, and see thinking, pictures and tokens
- Change the agent, model, effort and permissions from your phone, send photos and files, and use `/` commands
- Chats on your phone are in your folders, with subchats under them. Search them, open archived ones, and rename, pin, archive or delete them
- Ask on the side, carry on after a stop or a limit, send or remove queued messages, and type your own answer to a question
- See how much of your limits is used on your phone

## 0.36.0 (2026-12-31)

- Replies from subchats, messages from other chats and what you send over from the side chat reach the agent while it works, instead of waiting in line. Claude reads them before its next step, and Codex between two steps
- They show as one small line instead of a message. Click it to read the rest

## 0.35.0 (2026-12-30)

- Everything written in a chat is formatted: your own messages, side chats, queued messages, thinking and what subagents were asked
- Click a folder in a chat to open it in File Explorer. Click a file to see it in its folder
- Web addresses open in your browser, also when they're written as code, like `localhost:3000`

## 0.34.0 (2026-12-30)

- Make chats wider. Drag either edge of a chat, or pick Normal, Wide or Full under Chat width in General. Double-click an edge to put it back
- Your own messages are on the right, in side chats too

## 0.33.0 (2026-12-30)

- Agents ask you questions with a menu where the message box is. Pick an answer, type your own or skip it, with the mouse or the keyboard. Several questions come one at a time
- Codex and OpenCode can ask too, and wait for your answer

## 0.32.1 (2026-12-30)

- Side chats can send things to the main chat. Ask it to, like "push this to the main chat", or press Send to main chat under an answer

## 0.32.0 (2026-12-30)

- Start from GitHub. Press + and choose From GitHub to pick an open issue or pull request, or paste a link to one. The agent gets what it says, with the comments and reviews
- Tools cost far fewer tokens with models from your own keys and with OpenCode. They get a short version of each tool, and look up the rest when they need it. You can switch it off in Tools

## 0.31.0 (2026-12-30)

- Updates put themselves in while you're away. Foresail waits until nothing is running and you've left it alone for a few minutes, then comes back in the same place, with the same chat and what you'd typed. You can switch it off in General
- Foresail looks for a new version every minute
- Relaunching for an update also brings back your chat, your window and what you'd typed
- Choose how big a chat gets before Claude or Codex shrinks it by itself, like 300k. It's in General
- Start a new chat in a folder with the plus button on it

## 0.30.0 (2026-12-30)

- Search in Settings. It finds every setting, shortcut and skill, also by other words for it, and takes you straight there

## 0.29.0 (2026-12-30)

- Pick from the themes you have in VS Code, Cursor, Windsurf or VSCodium. Foresail finds them by itself, under From VS Code in Themes
- Use any font on your PC in a theme, or add one from a file. JetBrains Mono comes with Foresail now
- Keep a chat's own window on top of everything else, with the pin at the top of it
- A chat's own window has the chat's name in the taskbar
- Pasting a VS Code theme works for ones that leave out their background or text colour, like Dark+

## 0.28.0 (2026-12-29)

- Themes have a page of their own in Settings, with five new ones: Sea chart, Daylight, Kelp, Dusk and Beacon. Daylight and Beacon are extra easy to read
- Make your own theme. Pick a background, text and accent colour, and the rest follows. You can also change every other colour, the fonts and how round the corners are
- Share a theme by copying it as text, and paste one someone sent you. VS Code themes work too
- Text stays readable whatever colours you pick
- Switch themes from Ctrl+K, or type /theme in a chat

## 0.27.0 (2026-12-29)

- Folders can go inside a workspace. Drag one onto it, or pick "Move to workspace" in the folder's menu, and its chats can use all the workspace's folders. Take it out again and they only work in their own. Thanks to Trinyxt for this one
- The how-to guides have pictures

## 0.26.3 (2026-12-29)

- Runs on and Profile, behind the + button, open in a menu beside it, like More models does
- New how-to guides for everything Foresail does, on its GitHub page

## 0.26.2 (2026-12-29)

- A calmer message box. It only shows what you're using, on one line. Files, Plan first, Team, Boss, Separate copy, profiles and the computer it runs on are behind the + button, and the ones you turn on show next to it
- When you make a workspace, pick the folder agents start in right in the list, instead of in a dropdown that covered the buttons

## 0.26.1 (2026-12-29)

- Workspaces show in the sidebar as soon as you make them, with an icon of their own. Start a chat in one from there, or open its menu to rename, edit or remove it
- Chats you already have can join a workspace. Drag one onto it, and it keeps its whole conversation and can use all the folders from then on. Take it out again and it only works in its own

## 0.26.0 (2026-12-29)

- Workspaces. Put project folders together that belong together, such as an app and its website, and one chat can read and change all of them. Pick "New workspace" where you choose the folder for a new chat. Changes, undo, checks, separate copies and `@` files cover every folder, and it works with every agent and with folders on another computer

## 0.25.0 (2026-12-29)

- Skills work with every agent. Set one up for Claude or Codex and the others can use it too, by themselves or when you type `/` and its name. Each new chat gets a short list of them, about 1,000 tokens at most. Turn off the ones you don't need, or sharing altogether, in Settings, Skills
- Hidden keys. Give agents a key without pasting it into the chat, in Settings, Keys, or with `/key`. They're only told its name, and the commands they run can use it. Windows keeps the key itself, and if an agent prints it, the chat shows `[hidden]` instead. For every chat, or for one project
- Chats in their own window. Pick "Open in its own window" in a chat's menu, or type `/window`, and put it on your other screen. It keeps working if you close it or hide the main window

## 0.24.1 (2026-12-29)

- The buttons below the message box, such as Team and Boss, have more space between them

## 0.24.0 (2026-12-29)

- Second opinion. When an agent has changed files, press "Second opinion" below its reply and pick another model, such as GPT to check Claude's work. It gets your messages and the changes, but not the replies, so it uses few tokens. If it finds something, one click has the chat's agent check it and fix it. `/second-opinion` does the same
- Boss chats use fewer tokens. The boss used to read its whole chat again each time one of its chats was done. Now the replies come together once all of them are, and it only hears earlier when a chat fails, asks something, or has a part that another one waits for

## 0.23.3 (2026-12-29)

- Every model that can think harder or less hard has an effort selector now, on services you add with your own key that list the levels. Before, only Claude and GPT models had one there, with three levels
- You can fill in the address where a service lists those levels, on the Agents page. Without one, Foresail looks in the usual place

## 0.23.2 (2026-12-28)

- `/swarm` uses subagents inside the chat again. Agents had started opening a separate subchat for each part instead

## 0.23.1 (2026-12-28)

- Foresail keeps your chats and settings in `%APPDATA%\Foresail` now, instead of a folder with its old name. Everything moves there by itself the first time you open this version, along with your saved keys, SSH passwords and phone link

## 0.23.0 (2026-12-28)

- Point at what to change. In the preview, press the new pointer button, click a part of your page and say what should be different. You can pick several parts and send them together. The agent gets the exact part, and the file it's in where the page's framework says so
- Boss chats. Switch on Boss and give it something big. It splits the work between other chats, checks what comes back, puts it together, and only comes to you for what you have to decide. The boss and its chats share a token limit, which you can change under General

## 0.22.0 (2026-12-28)

- Agents look at the page they're building. They see a picture of it, read its errors, click around and type, then fix what's wrong, without you asking. They only get to pages on your computer, in a browser without your sign-ins, and you see each picture in the chat. You can switch it off under General
- When GitHub's checks fail on a pull request a chat opened, the errors go back to the agent, which fixes them and pushes again. The chat shows how the checks are doing. It tries twice, which you can change under Checks, and never merges anything
- See what uses a chat's tokens, such as skills, tools or long command output, and where to switch it off. Click the token count at the top of a chat
- Pick Automatic as the model, and small work goes to a cheap model and hard work to a strong one. A chat that gets stuck moves up. Choose which models it uses under Models in Settings

## 0.21.0 (2026-12-28)

- See what an agent is doing while it works, such as "Running a command" or "Writing to a file", and how long it's been at it. It used to only say "Working"
- When nothing new has come in for 2 minutes, the chat says so, and when Foresail will stop the agent
- Continue where an agent was stopped, with the button that shows up in the message box. Thanks to Trinyxt for this one and the next
- The step an agent is on stands out, and you can open any step to read the whole command
- The new chat page only shows agents you have installed. The rest are on the Agents page

## 0.20.0 (2026-12-28)

- Import chats from Factory Droid. Pick Droid under Import, and carry on with any of your agents. Thanks to Trinyxt for adding this

## 0.19.0 (2026-12-28)

- Subchats. Start a chat under another one from its menu, or put one there that you already have. They're tucked in below it in the sidebar, and archived or deleted together with it
- Agents can work together across chats. Claude, Codex and OpenCode can start subchats, read your other chats and send them messages, and replies come back by themselves. A chat can never get another one to do more than it may do itself. You can switch this off in Settings
- Nothing has to be installed on computers you reach over SSH any more. Agents stay on this PC with your own sign-in, and work on the files and run commands over there. Agents you added with an API key, and tools you set up in Foresail, now work there too
- SSH keeps one connection open for everything: agents, files, the terminal and previews. That helps with servers whose firewall limits how often you may connect
- In "Ask first", Codex and OpenCode now ask before they change files or run commands on another computer
- Gemini and other agents that can't take tools from Foresail don't work over SSH any more

## 0.18.1 (2026-12-28)

- Pick where agents run under "Runs on", below the message box: this PC, or any computer you've added over SSH. Each one has a name and its own settings
- Move a chat you've already started to another computer, or back to this PC. The agent is told the conversation so far. Files stay where they are
- Sign in with a password, or unlock a key that has a passphrase. Foresail asks when it needs one, and can remember it in Windows Credential Manager
- The first time you connect to a computer, Foresail shows its fingerprint and asks if it's the right one, instead of opening a console window
- Pick which SSH key each computer uses. Foresail only keeps where the file is, never the key
- Clearer messages when a key can't be used, such as PuTTY keys, or ones other people on your PC can open

## 0.18.0 (2026-12-28)

- Work on another computer over SSH. Choose "Folder on another computer" in the folder menu, and agents, the terminal, changes, commits and separate copies all happen there. It has to run Linux or macOS with your agents installed
- Preview what you're building next to the chat. Web pages show up by themselves once they're running, at full, tablet or phone size, and you can watch an app's window too. One click attaches a picture of either to your message
- Set a tool up once in Settings and Claude, Codex and OpenCode can all use it. Its keys are kept in Windows Credential Manager
- Tools that haven't been used in 20 messages are pointed out, so you can turn them off and save tokens. Codex's own tools can be turned off too
- Token limits. Type `/limit 2M`, or click the number at the top of a chat, and it stops and asks you when it gets there. Settings has one for goals
- Profiles. Save an agent, model, effort and instructions under a name like "Reviewer", and pick it with one click
- `/btw` and the side chat work with every agent, not only Claude

## 0.17.0 (2026-12-27)

- Chats that hit a usage limit wait, and carry on by themselves when it resets, as long as Foresail is open. You can also carry on straight away, use another agent, or cancel
- Comments on changed lines that you haven't sent are still there after you close Foresail
- When a project is a folder inside a bigger repository, separate copies start in that folder, so the setup command runs in the right place
- A team stops when Claude runs into an error, instead of going on to the next step

## 0.16.0 (2026-12-27)

- The usage panel shows how many usage resets you have saved in Codex and when the next one expires. Claude's show up too if Claude Code reports them

## 0.15.0 (2026-12-27)

- Agent wires can be any colour. Click a wire on the Agents page and mix one, or type its code

## 0.14.0 (2026-12-27)

- Six looks to pick from in Settings, under General: Mist, Sea glass and Dawn for light, and Slate, Deep sea and Black for dark. Pick one of each, and the System theme switches between them with Windows
- Red text is a little darker in light mode, so it's easier to read

## 0.13.1 (2026-12-27)

- Menus stay inside the window. With lots of projects, the folder menu ran off the bottom, and "Add another folder" couldn't be reached. Now it's always in view
- The `/` and `@` lists on the home screen fit in small windows too

## 0.13.0 (2026-12-26)

- `@` now finds files outside the project too: ones in Downloads, Desktop and Documents show up, and typing a path like `C:\` looks anywhere on your PC. It works in chats without a folder, and says so when nothing fits
- Comment on changed lines: point at a line in Changes, say what's wrong, and send all your comments to the agent together
- Agents going in circles get a nudge: when the same thing fails 3 times in the same way, Foresail tells Claude to try something else. For other agents it tells you, and you can stop them and do the same with one click. Turn it off in Settings, under General

## 0.12.0 (2026-12-26)

- Project notes: agents write down what they find out about a project, and every new chat there starts with it, so they don't spend tokens working it out again. Read, change or turn them off in Settings, under Notes
- Separate copies that are ready to run: in Settings, under Copies, choose a command to run first, like `npm ci`, and the files git leaves out that a copy needs, like `.env`
- Send now: a message that's waiting can go to the agent while it works. Claude reads it before its next step, and Codex and others are stopped and carry on with it in mind
- Type `@` to point an agent at a file, so it doesn't have to look for it

## 0.11.1 (2026-12-26)

- Foresail can keep running in the tray when you close it: turn on "Keep running when closed" in Settings. Agents carry on, and nothing is drawn, so it doesn't use your graphics card
- Much less work for your graphics card while agents are busy, and the animations stop while you're in another window

## 0.11.0 (2026-12-26)

- Free checks: set a project's test command in Settings, under Checks, and Foresail runs it whenever an agent has changed files. A pass costs no tokens, and a failure sends the agent only the errors to fix
- `/goal` doesn't end on the agent's word while those checks fail
- In a team, failing checks go back to the coder before the checker starts. The checker gets the changed lines and the result, instead of looking for them itself
- Shrink a long chat to save tokens: the agent sums it up and carries on from the summary instead of reading everything again. Foresail offers it when a chat gets long, or type `/compact`
- `/compact` now really shrinks chats with Codex and other agents. Before, they kept reading the whole chat
- See how full a chat is by clicking its token count
- Pick a cheaper model for a swarm's subagents in Settings, under Team
- Codex's subagents in a swarm no longer each get a copy of the whole chat

## 0.10.4 (2026-12-26)

- After an update, a wave throws the boat to its place above the heading on the home screen, where it stays
- Turn the animation after an update off in Settings, under Updates

## 0.10.3 (2026-12-26)

- After an update, the boat sails in while Foresail loads, and then the sky and the water part to show it. Click or press any key to skip it
- Pictures from your PC now show in agents' replies. One that's been moved or deleted says so instead of looking broken

## 0.10.2 (2026-12-26)

- `/swarm` now splits a big task between lots of subagents working at once, in the chat you're in, and opens the panel where you can watch them. Say how many if you want a certain number. Works with Claude and Codex

## 0.10.1 (2026-12-26)

- `/goal` keeps the agent going until the task is done and checked. Choose how many rounds it may take in Settings, under Longest goal
- `/swarm` gives one task to three agents at once: one plans, one builds and one checks, each in its own copy of the project
- `/loop` sends the same message every so often
- `/fork` carries on in a new chat, and `/export` saves a chat to your Downloads folder
- More commands: `/plan`, `/review`, `/grill-me`, `/commit`, `/pr`, `/diff`, `/branch` and `/resume`
- Some commands now work on the start screen too
- Thanks to Trinyxt for these

## 0.10.0 (2026-12-26)

- See what subagents are doing. Click one in the chat, or the new button at the top, to open them in a panel on the side: each one's steps as they happen, and what it reported. Works with Claude and Codex
- Your phone shows subagents too
- Stop one of Claude's subagents without stopping the rest
- When a subagent wants permission, you're told which one is asking
- A chat stays open until subagents working in the background have finished
- Pick the model for a new chat on your phone

## 0.9.0 (2026-12-26)

- Remote control: read and answer your chats, allow commands and start new chats from your phone, while they run on your PC. Switch it on in Settings, under Remote, and scan the code

## 0.8.0 (2026-12-26)

- Delete or archive lots of chats at once: press Select chats at the top of the sidebar, or Ctrl+click and Shift+click them

## 0.7.1 (2026-12-26)

- Gemini (agy) can plan, code or check in a team
- The team menu says when an agent is missing because it isn't installed

## 0.7.0 (2026-12-26)

- Keep the winner: compare what each agent did in split view, and bring the version you like into your project
- Ctrl+K also finds words inside messages, and takes you to them
- An agent that hasn't done anything for 30 minutes is stopped, and you're told. Change how long in Settings

## 0.6.1 (2026-12-26)

- Checks for updates as soon as the app opens
- The heading on the home screen is different every time you open the app

## 0.6.0 (2026-12-26)

- See what changed in each version under What's new in Settings

## 0.5.1 (2026-12-26)

- Queued messages are still there after you close and reopen the app
- Stop works while an agent is still starting, and on one that ignores its input
- A team chat no longer says it finished when the checker still found problems
- The checker is told about every file that changed, including ones changed with commands
- See which files changed during a check, and undo them

## 0.5.0 (2026-12-26)

- Undo an agent's changes from any message, and redo them
- Pick which files go back before anything happens. Files you also edited are left out unless you tick them

## 0.4.0 (2026-12-26)

- Windows tells you when a chat finishes, fails or needs you. Click the alert to open that chat

## 0.3.2 (2026-12-26)

- In team chats, the wire fades to the color of whichever model is working

## 0.3.1 (2026-12-26)

- Wires in the sidebar curve in from the left
- A different heading on the home screen every day

## 0.3.0 (2026-12-26)

- Updates download in the background and install when you close or relaunch
- Opening the app twice brings up the copy that's already open
- Folders sit further left, so they're easier to tell apart from chats

## 0.2.0 (2026-12-25)

- Import chats from Codex, ChatGPT and Gemini
- Check for updates in Settings

## 0.1.0 (2026-12-25)

- The first version
