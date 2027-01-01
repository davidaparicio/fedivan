# Bluesky sign-in trial

Checks, with a real account, that Bluesky lets Fedivan read your timeline with one permission and nothing
more. The rest of the Bluesky work waits for the answer
([research R3](../../specs/001-merged-timeline/research.md#r3-bluesky-access)). This folder is deleted once
Fedivan is built.

## Run it

You need Node.js 22.17 or newer, and a browser on the same machine. From the root of the repository:

```bash
cd trials/bluesky-sign-in
npm ci
node trial.mjs your-handle.bsky.social
```

1. Open the `http://127.0.0.1:…` address it prints. It takes you to Bluesky's own page.
2. Sign in there. Your password goes to Bluesky only; the trial never sees it.
3. **Look at what the page asks for before you accept.** With the single permission, it may only say that
   "an application on your device wants to access your account", with no details: Bluesky's page does not
   describe this permission. It must not mention posting, messages, or your email address. If it does,
   choose "Deny access".
4. Go back to the terminal, and share the report together with what the page said.

`npm ci` reports known problems in zod 3, a package Bluesky's library depends on. They are accepted in the
[plan](../../specs/001-merged-timeline/plan.md#risks).

## Read the report

A successful run looks like this:

```text
----- Report: safe to share -----
Asked for:    reading the timeline only
Sign-in page: offered by the server
Sign-in:      completed
Server:       Bluesky's own
Permission:   exactly what was asked
Timeline:     100 posts read, older posts available
Renewal:      works, and the timeline can still be read
Preferences:  refused, as it should be
Access ended: yes, checked
Versions:     Node.js v26.…, @atproto/oauth-client-node 0.7.0
Result:       PASSED
---------------------------------
```

"Preferences" is a call the trial has no permission for. Bluesky refusing it shows that the limit is real.

| If it says | Then |
|---|---|
| `Sign-in page: not reached: IdentityResolverError` | Check the spelling of the handle and the internet connection |
| `Sign-in page: not reached: invalid_scope`, or a similar refusal | Run it with `--fallback` |
| `Sign-in: not completed: access_denied` | Access was denied on Bluesky's page. Run it again to accept |
| `Timeline: not read: HTTP 403` | Run it with `--fallback` |
| `Timeline: not read: HTTP 5…` | Bluesky has a problem. Try again later |
| `Access ended` is anything but `yes, checked` | Remove the access yourself at <https://bsky.social/account>, or at the same page on your own server |

## The fallback

```bash
node trial.mjs your-handle.bsky.social --fallback
```

This asks for Bluesky's ready-made "Read-only access to all content". It also covers your notifications and
preferences, and includes one call that marks notifications as seen. The trial never makes that call. It does
ask for your preferences, to compare, and discards the answer unread. Share this report too.

## What it does with your account

- It reads one page of your timeline twice, and counts the posts. It changes nothing.
- It keeps the access in memory only and ends it before it stops, including after Ctrl+C.
- The report contains no handle, post, password or access detail.
