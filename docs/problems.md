# Problems and how to fix them

[All guides](README.md)

## My agent isn't on the new chat page

Only installed agents show up there.

1. Open a terminal and run the agent's command, such as `claude`. If that doesn't work, [install it](start.md#install-an-agent) first.
2. In Foresail, press **Add** next to the agents, then **Check again**.
3. Still missing? Close Foresail completely and open it again, so it notices newly installed programs.

If its command has another name or place on your PC, press **Edit** next to it and change the command.

## The agent says I'm not signed in

Type `/login` in a chat with Claude or Codex, and follow the steps in the terminal. For other agents, run their command in a terminal and sign in there.

If Claude keeps using the wrong account or server, turn on **Always use my Claude account** in **General** in Settings.

## Windows warns me about the installer

It isn't signed, so Windows doesn't know it. Choose **More info**, then **Run anyway**. Only do that for the file from [Foresail's releases](https://github.com/raicug/Foresail/releases).

## The chat says Retrying

The service behind the agent isn't answering properly, so the agent keeps trying by itself. The chat shows how many times it has tried, what's wrong, and when the next try is. If the service gave a reason, that's there too.

- **Overloaded, or has a problem:** it's on their side. Wait, or pick another model.
- **Sent an empty reply:** Foresail asks again a few times. If it stays empty, send your message again or pick another model.
- **Too many requests:** wait a minute, or run fewer chats at once.
- **Can't be reached:** check your connection, and the address on the **Agents** page.
- **Didn't accept the key, or no credit left:** press stop, then fix it with the service or on the **Agents** page.

Codex doesn't say how many times it will try, so with Codex you only see the count, and only for services you added.

## The agent seems stuck

The chat says so when nothing new has come in for 2 minutes. Press **Esc** to stop it, then the play button to have it carry on.

Foresail also stops quiet agents by itself. Change how long it waits under **Stop stuck agents** in **General** in Settings.

## The agent keeps trying the same thing

When the same thing fails three times, Foresail tells Claude to try something else. With other agents, press **Tell it to change course**.

Models from services you added are also told when they keep opening the same page or reading the same thing, and so are their subagents. If one still won't stop, open **Subagents** and press **Stop**.

A stronger model or a [second opinion](changes.md#get-a-second-opinion) can help too.

## I can't undo, or don't see any changes

Undo needs [Git](https://git-scm.com) installed. The changes panel also needs the folder to be a Git repository. If it isn't one, type `!git init`.

## My test or setup command fails in a separate copy

The copy starts without the things Git leaves out, such as installed packages and `.env`. [Set up copies](changes.md#work-in-a-separate-copy) so they're there before the agent starts.

## My phone can't connect

- Your PC has to be on, with Foresail open or in the tray.
- Look at **Remote** in Settings. If it says another copy of Foresail took over, switch it off and on.
- The code only works for 5 minutes. Press **Add a phone** for a new one.

## It can't connect over SSH

Press the gear next to the connection under **Runs on**, then **Test connection**. It says what's wrong.

- PuTTY keys don't work. Export the key as an OpenSSH key from PuTTYgen, and pick that one.
- The computer has to run Linux or macOS.

## Something else

[Tell us about it on GitHub](https://github.com/raicug/Foresail/issues). Say which version you have, which is at the bottom of **General** in Settings, and leave out keys and anything private.
