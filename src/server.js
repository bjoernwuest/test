// sw:AaLLlp4EcImAvOkbBRlNcw file
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createClickCount } from "./count.js";

// sw:AaLLlp4EcImAvOkcF1lhyQ
const startPage = readPageFile("index.html");
// sw:AaLLy5UddbyXI58XXqS3Kg
const pageScript = readPageFile("page.js");
// sw:AaLLy5UddbyXI58YZZqJXA
const pageStyle = readPageFile("style.css");

// sw:AaLLy5UddbyXI58Z1UQspw
function readPageFile(name) {
	return readFileSync(new URL(`page/${name}`, import.meta.url), "utf8");
}

// sw:AaLLy5UddbyXI58au59AFA
function answerWith(response, status, type, body) {
	response.writeHead(status, {
		...(type && { "Content-Type": `${type}; charset=utf-8` }),
		"Cache-Control": "no-store",
		// A click on a new connection can still be cancelled while there is no
		// network. On one that is already open, it would arrive later and count.
		Connection: "close",
	});
	response.end(body);
}

// sw:AaLLlp4EcImAvOkd2MmhjQ
/**
 * Creates the HTTP server of the app, which doesn't listen yet.
 *
 * GET / delivers the start page, POST /clicks raises the count by one, and
 * GET /count only reads it. The last two answer with the JSON object
 * `{ "count": 6, "run": "…" }`. Each GET /count also logs one line with the words
 * "no usable answer to a click". When something throws, the answer has the
 * status 500 and no details, and the error goes to the log.
 *
 * @param clickCount what `createClickCount` returns
 * @param log a `Console`, such as the global `console`
 */
export function createApp(clickCount, log) {
	const routes = {
		"GET /"() {
			const { count, run } = clickCount.read();
			const page = startPage
				.replace("{{count}}", count)
				.replace("{{run}}", run);
			return ["text/html", page];
		},
		"GET /page.js": () => ["text/javascript", pageScript],
		"GET /style.css": () => ["text/css", pageStyle],
		"GET /count"() {
			log.warn(
				"A page asks for the count: it got no usable answer to a click.",
			);
			return ["application/json", JSON.stringify(clickCount.read())];
		},
		"POST /clicks": () => [
			"application/json",
			JSON.stringify(clickCount.raise()),
		],
	};

	return createServer((request, response) => {
		const [path] = request.url.split("?", 1);
		const route = routes[`${request.method} ${path}`];
		if (!route) {
			answerWith(response, 404);
			return;
		}
		try {
			answerWith(response, 200, ...route());
		} catch (error) {
			log.error(error);
			answerWith(response, 500);
		}
	});
}

// sw:AaLLlp4EcImAvOke7WOcWg
/**
 * Starts the app on the port in PORT (0 picks a free one), or on 3000, and logs
 * its address, such as `http://localhost:3000`.
 */
export function startServer() {
	const server = createApp(createClickCount(), console);
	server.on("error", (error) => {
		console.error(error);
		// If the app couldn't start, nothing is left to do and Node.js ends by itself.
		if (!server.listening) {
			process.exitCode = 1;
		}
	});
	// Passed as `port`, a PORT that is no number is an error. Passed on its own, it
	// would name a local socket.
	server.listen({ port: process.env.PORT || 3000 }, () => {
		console.log(`http://localhost:${server.address().port}`);
	});
}

if (import.meta.main) {
	startServer();
}
