// sw:AaLLlp4EcImAvOlDAUixbQ file
import { once } from "node:events";
import { createServer, request as sendRequest } from "node:http";
import { buffer } from "node:stream/consumers";

// sw:AaLLlp4EcImAvOlEFKwNHA
function kindOf({ method, url }) {
	if (method === "POST" && url === "/clicks") {
		return "clicks";
	}
	return method === "GET" && url === "/count" ? "questions" : "others";
}

// sw:AaLLlp4EcImAvOlFMEI95g
/**
 * Stands between browser and app. What happens to clicks (POST /clicks) and to
 * questions for the count (GET /count) is set for each kind on its own:
 *
 * - "pass": the request reaches the app and its answer the browser
 * - "refuse": the connection is closed at once, and the app gets nothing
 * - "hold requests": silence; the app gets nothing until `reconnect`
 * - "hold answers": the app gets the request, but its answer is held
 *
 * Everything else, such as opening the page, always passes.
 */
export async function startRelay(t, app) {
	const modes = { clicks: "pass", questions: "pass", others: "pass" };
	const received = { clicks: 0, questions: 0, others: 0 };
	const usedConnections = new WeakSet();
	let requests = [];
	let answers = [];

	async function askApp({ request, body }) {
		const { method, url: path, headers } = request;
		const { hostname, port } = new URL(app.url);
		const sent = sendRequest({
			hostname,
			port,
			method,
			path,
			headers,
			agent: false,
		});
		sent.end(body);
		const [answer] = await once(sent, "response");
		return {
			status: answer.statusCode,
			headers: answer.rawHeaders,
			body: await buffer(answer),
		};
	}

	async function deliver({ response, cancelled }, answer) {
		if (cancelled) {
			return;
		}
		response.writeHead(answer.status, answer.headers);
		response.end(answer.body);
		await Promise.race([once(response, "finish"), once(response, "close")]);
	}

	async function pass(exchange) {
		try {
			const answer = await askApp(exchange);
			if (modes[exchange.kind] === "hold answers") {
				answers.push({ exchange, answer });
			} else {
				await deliver(exchange, answer);
			}
		} catch {
			// The app can't be reached, so the browser gets no answer either.
			exchange.response.destroy();
		}
	}

	const server = createServer(async (request, response) => {
		const kind = kindOf(request);
		const exchange = {
			kind,
			request,
			response,
			cancelled: false,
			onUsedConnection: usedConnections.has(request.socket),
		};
		usedConnections.add(request.socket);
		response.on("close", () => {
			exchange.cancelled = !response.writableFinished;
		});
		received[kind]++;
		if (modes[kind] === "refuse") {
			request.socket.destroy();
			return;
		}
		exchange.body = await buffer(request).catch(() => Buffer.alloc(0));
		if (modes[kind] === "hold requests") {
			requests.push(exchange);
		} else {
			await pass(exchange);
		}
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => {
		server.close();
		server.closeAllConnections();
	});

	return {
		url: `http://127.0.0.1:${server.address().port}`,
		/** Sets what happens from now on, for example `{ clicks: "refuse" }`. */
		set: (changes) => Object.assign(modes, changes),
		/** How many requests of this kind the browser has sent so far. */
		received: (kind) => received[kind],
		/** How many requests of this kind are held and not cancelled. */
		heldRequests: (kind) =>
			requests.filter(
				(exchange) => exchange.kind === kind && !exchange.cancelled,
			).length,
		/** The counts in the held answers of this kind, in the order they came. */
		heldAnswers: (kind) =>
			answers
				.filter(({ exchange }) => exchange.kind === kind)
				.map(({ answer }) =>
					answer.status === 200
						? JSON.parse(answer.body).count
						: `no count, but status ${answer.status}`,
				),
		/** Delivers the held answer that came last, if there is one. */
		async releaseLastAnswer() {
			const last = answers.at(-1);
			answers = answers.slice(0, -1);
			if (last) {
				await deliver(last.exchange, last.answer);
			}
		},
		/**
		 * Lets everything pass again, also the held requests, all at the same moment.
		 * Those the browser has cancelled are dropped. Only on a connection that was
		 * already used before the silence do they still arrive, as in a real network:
		 * there the computer has already accepted the data and goes on sending it.
		 */
		async reconnect() {
			Object.assign(modes, { clicks: "pass", questions: "pass" });
			const arriving = requests.filter(
				({ cancelled, onUsedConnection }) => !cancelled || onUsedConnection,
			);
			requests = [];
			await Promise.all(arriving.map(pass));
		},
	};
}
