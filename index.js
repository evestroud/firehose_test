import { Firehose } from "@atproto/sync";
import { IdResolver, DidResolver } from "@atproto/identity";
import { AtpAgent } from "@atproto/api";
import { env } from "process";
const loginHandle = env["LOGIN_HANDLE"];
const loginPassword = env["LOGIN_PASSWORD"];
const agent = new AtpAgent({
    service: "https://bsky.social",
});
await agent
    .login({
    identifier: loginHandle,
    password: loginPassword,
})
    .then((res) => console.log("Logged in!"));
const idResolver = new IdResolver();
const didResolver = new DidResolver({});
const firehose = new Firehose({
    filterCollections: ["app.bsky.feed.post"],
    idResolver,
    service: "wss://bsky.network",
    handleEvent: async (evt) => {
        if (evt.event == "create" &&
            evt.record?.langs?.includes("en")) {
            let poster = (await agent.getProfile({ actor: evt.did })).data;
            // if (poster.description.includes("🏳️‍⚧️") || poster.handle.includes("🏳️‍⚧️")) {
            console.log("-- " +
                poster.displayName +
                " - " +
                poster.handle +
                " - " +
                evt.record.createdAt);
            console.log(evt.record.text);
            // @ts-ignore
            if (evt.record.embed) {
                // console.log(evt.record.embed);
                // console.log("embed:");
                // @ts-ignore
                if (evt.record.embed["$type"] == "app.bsky.embed.images") {
                    console.log(" !! IMAGE !! ");
                    // @ts-ignore
                    evt.record.embed.images.map(async (imageEmbed) => {
                        console.log(imageEmbed);
                        let didDoc = await didResolver.resolve(evt.did);
                        // let client = new XrpcClient({host: didDoc.service?.serviceEndpoint})
                        console.log(didDoc);
                        // TODO agent.call(didDoc.service[0].serviceEndpoint.toString(), {});
                        // console.log(
                        //   await agent.com.atproto.sync.getBlob({
                        //     did: evt.did,
                        //     cid: imageEmbed.ref,
                        //   }),
                        // );
                        // console.log(alt);
                    });
                }
            }
            // console.log(evt);
            // }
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
