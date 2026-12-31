<!-- sw:AaLLlp4EcImAvOkW_71xSQ file -->
# Click counter

A web page with one number and one button, "Click me". Each click raises the
number by one. All visitors share the same number, whichever browser or device
they use.

The number is kept only in the memory of the running app: **a restart sets it
back to 0**.

## Start

You need [Node.js](https://nodejs.org) 26 or newer and nothing else:

```sh
node src/server.js
```

The app writes its address to the log, normally `http://localhost:3000`. It
listens on all network addresses of the computer, so others can open it under the
computer's name or IP address, with `:3000` at the end. The connection is not
encrypted.

To use another port, set `PORT` (0 picks a free one):

```sh
PORT=8080 node src/server.js
```

## When something goes wrong

- A click without an answer is given up after two seconds and is not sent again.
  The page then asks for the count, at once and then every second, until it has a
  count from after that click. Visitors see no notice.
- Clicks of other visitors, and a restart, show on an open page only after the
  visitor clicks or reloads.
- Errors are written to the app's log, which is the output of the start command.
  This includes a failed start, for example because the port is in use, and a line
  whenever a page asks because it "got no usable answer to a click". A page that
  never reaches the app again can't be noted there.

## Checks

With [mise](https://mise.jdx.dev), which also installs the right Node.js:

```sh
mise run setup     # install the development libraries
mise run lint      # check the code with Biome
mise run unit      # test the server
mise run playbook  # test the page
mise run start     # start the app
```

Both kinds of tests open the page in a real browser and need Chromium. They look
for it at `/usr/bin/chromium`; set `CHROMIUM_PATH` if it is somewhere else.

How the app works inside is described in [docs/architecture.md](docs/architecture.md).
