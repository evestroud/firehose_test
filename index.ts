import { Firehose, Create } from "@atproto/sync";
import { IdResolver, DidResolver } from "@atproto/identity";
import { AtpAgent, AtpSessionData, AtpSessionEvent } from "@atproto/api";
import { XrpcClient } from "@atproto/xrpc";
import terminalImage from "terminal-image";
import { env } from "process";
import { exit } from "process";
import { PostView } from "@atproto/api/dist/client/types/app/bsky/feed/defs";
import { existsSync, writeFile } from "fs";
import { readFile } from "fs/promises";

// TODO improve abstraction for post display functions
// separate display logic from post-gathering logic, i.e. from the original
// post gathered from the firehose, get embeds, author data, parent thread
// info all first & structure into nested object blob, then pass to display
// function for formatting & stdout
// TODO get & display embedded post in displayPost
// ... TODO identify & condense multi-posts??? (posting from the thread creator)
// TODO get & display images

const loginHandle = env["LOGIN_HANDLE"];
const loginPassword = env["LOGIN_PASSWORD"];
const sessionFile = loginHandle + ".session";

const agent = new AtpAgent({
  service: "https://bsky.social",
  persistSession: (evt: AtpSessionEvent, sess?: AtpSessionData) => {
    if (evt == "create") {
      let fileName = sess.handle + ".session";
      writeFile(fileName, JSON.stringify(sess), {}, () =>
        console.log(`Session saved for ${sess.handle}.`),
      );
    } else if (evt == "update") {
      console.log(`Session resumed for ${sess.handle}!`);
    } else {
      console.log("Unexpected session resume state:");
      console.log(`evt: ${evt}`);
      console.log("sess?:");
      console.log(sess);
    }
  },
});

if (existsSync(sessionFile)) {
  console.log(`Resuming session for ${loginHandle}...`);
  await agent.resumeSession(
    JSON.parse(await readFile(sessionFile, { encoding: "utf-8" })),
  );
} else {
  await agent
    .login({
      identifier: loginHandle,
      password: loginPassword,
    })
    .then((res) => {
      if (res.success) {
        console.log("Logged in!");
      } else {
        console.error("Login failed!");
        exit(1);
      }
    });
}

const getFollows = async (agent: AtpAgent) => {
  let {
    data: { follows, cursor },
  } = await agent.getFollows({ actor: agent.did });
  while (cursor) {
    let next = await agent.getFollows({ actor: agent.did, cursor });
    follows = follows.concat(next.data.follows);
    cursor = next.data.cursor;
  }
  return follows;
};
const following = (await getFollows(agent)).map((follow) => follow.did);

const idResolver = new IdResolver();
const didResolver = new DidResolver({});
const firehose = new Firehose({
  filterCollections: ["app.bsky.feed.post"],
  idResolver,
  service: "wss://bsky.network",
  handleEvent: async (evt) => {
    if (
      evt.event == "create" &&
      (evt.record?.langs as Array<String>)?.includes("en") &&
      following.includes(evt.did)
    ) {
      await gatherPostInfo(evt);
    }
  },
  onError: (err) => {
    // console.error(err);
  },
});

firehose.start();

process.on("beforeExit", async () => {
  await firehose.destroy();
  await agent.logout();
});

async function gatherPostInfo(evt: Create) {
  let uris = [evt.uri.toString()];
  if (evt.record.reply) {
    // @ts-ignore
    uris.push(evt.record.reply.parent.uri);
    // @ts-ignore
    if (evt.record.reply.parent.uri !== evt.record.reply.root.uri) {
      // @ts-ignore
      uris.push(evt.record.reply.root.uri);
    }
  }
  console.log(uris);
  let [post, parent, root] = (await agent.app.bsky.feed.getPosts({ uris })).data
    .posts;
  console.log(post);
  console.log(parent);
  console.log(root);
  console.log("------------------\n\n\n");
  // console.log(evt);
  // if (evt.record.reply) {
  //   let parent = (
  //     await agent.app.bsky.feed.getPosts({
  //       // @ts-ignore
  //       uris: [evt.record.reply.parent.uri],
  //     })
  //   ).data.posts[0];
  //   // @ts-ignore
  //   if (evt.record.reply.parent.uri !== evt.record.reply.root.uri) {
  //     let root = (
  //       await agent.app.bsky.feed.getPosts({
  //         // @ts-ignore
  //         uris: [evt.record.reply.root.uri],
  //       })
  //     ).data.posts[0];
  //     // displayPostBskyApi(root);
  //     // console.log("...");
  //   }
  //   // displayPostBskyApi(parent);
  //   // console.log("-");
  // }
  // let poster = (await agent.getProfile({ actor: evt.did })).data;
  // console.log(
  //   "-- " +
  //     poster.displayName +
  //     " - " +
  //     poster.handle +
  //     " - " +
  //     new Date(evt.record.createdAt as string).toLocaleString(),
  // );
  // console.log(evt.record.text);
  // TODO embeds, quotes, replies
  // if (evt.record.embed) {
  //   console.log(evt.record.embed);
  // }
  // console.log();
}

async function displayPostBskyApi(post: PostView) {
  if (post === undefined) {
    console.error("No post content???");
    return;
  }
  console.log(
    "--- " +
      (post.author
        ? post.author.displayName + " - " + post.author.handle
        : "<no author>") +
      " - " +
      // @ts-ignore
      new Date(post.record.createdAt as string).toLocaleString(),
  );
  console.log(
    // @ts-ignore
    (post.record.text as string)
      .split("\n")
      .map((line) => "-- " + line)
      .join("\n"),
  );
}
