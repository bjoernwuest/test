<!-- sw:AaLLy5UddbyXI58DQUksmw file -->
# Architecture

The app is one Node.js process that delivers one page. Page and server are plain
JavaScript without a framework, and the app needs no library. Nothing is written
to disk.

## Parts

| File                  | What it does                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/count.js`        | Keeps the click count in memory, starting at 0, and the run mark. The count can only be read or raised by one.      |
| `src/server.js`       | The HTTP server: `createApp` answers the requests, `startServer` starts it on the port in `PORT` or on 3000.        |
| `src/page/index.html` | The start page, with places for the count and the run mark.                                                         |
| `src/page/page.js`    | Sends the clicks, asks for the count when needed and decides which answer is shown.                                 |
| `src/page/style.css`  | The look of the page.                                                                                               |
| `tests/unit`          | Tests of the server: made-up requests, errors and the log.                                                          |
| `tests/playbook`      | Tests of the requirements in Chromium.                                                                              |
| `tests/support`       | Helpers for the tests: starting the app and visitors, a relay that disturbs the network, a clock that can be moved. |

The **run mark** is a random text that the server makes up when it starts. Two
answers with the same mark come from the same run. The mark doesn't tell which of
two runs is newer.

## Requests

| Request                          | Effect                                            | Answer                                                    |
| -------------------------------- | ------------------------------------------------- | --------------------------------------------------------- |
| `GET /`                          | none                                              | the page, with the count and the run mark written into it |
| `GET /page.js`, `GET /style.css` | none                                              | the page's script and style                               |
| `POST /clicks`                   | raises the count by one, whatever is sent with it | `{ "count": 6, "run": "…" }`                              |
| `GET /count`                     | writes one line to the log                        | `{ "count": 6, "run": "…" }`                              |
| anything else                    | none                                              | status 404                                                |

A query after the address is ignored. No request can set the count or raise it by
more than one.

Every answer has `Cache-Control: no-store`, so the browser stores none, and
`Connection: close`, so each click needs a new connection. Without a network there
is no such connection, and the page can cancel the click before it is ever sent.

## How a click runs

1. The page sends `POST /clicks`, once. Several clicks can be under way at the same
   time; none waits for another or cancels it.
2. The server raises the count and answers with it. The page shows the count if it
   is newer than the one shown.
3. Two seconds after the click, a request without an answer is cancelled, and an
   answer that comes later is ignored.

The button is disabled until the script is ready, so no click is lost before.

## When the page asks for the count

The page asks with `GET /count` when a click failed: it was refused, given up,
answered with an error, or its answer can't be placed (see below). The number on
the page stays as it is until there is a newer one.

- The page asks at once, and again one second after each failed try. Each try has
  the same limit of two seconds. If another click fails during that second, the
  page asks at once.
- Only one question is under way at a time.
- The asking ends with a usable answer to a question that was sent after the last
  failed click. If a click fails while a question is under way, the answer to that
  question may be shown, but the page then asks once more: at once after a usable
  answer, or one second later if the question failed.

## Which answer is newer

Answers can arrive in another order than they were sent, even across a restart.
The page numbers its requests and applies one rule to clicks and questions:

- **Same run mark as the number shown:** the answer is shown if its count is
  higher. It is usable even if it isn't.
- **Another run mark, and the request was made after the page first received the
  mark it shows:** no earlier run can have answered it, so its run is newer. It is
  shown, even if its count is lower.
- **Another run mark, but an earlier request:** the answer can't be placed. It is
  not shown and counts as failed, so the page asks.

A page that the browser brings back as it was left, for example with the back
button, reloads itself.

## Errors

Errors go only to the log, which is the output of the process. When a request
fails inside the server, the error is logged and the answer is status 500 without
details. When the app can't start, for example because the port is in use, the
error is logged and the process ends with exit code 1. Visitors see no notice.

Each `GET /count` is logged, because a page asks only after a click without a
usable answer. This is how the operator learns of clicks that found no connection.
A page that never reaches the server again can't be noted.
