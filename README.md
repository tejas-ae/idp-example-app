# idp-example-app

A small web app for trying out an internal developer platform. The platform builds it from this repository, tests it once without any access to the cloud, and puts it online on AWS.

It needs no database and has no dependency. The page shows from which commit it was built, so a new version is easy to recognize.

## What an app has to do

| Rule | In this app |
| --- | --- |
| A `Dockerfile` at the top of the repository | [Dockerfile](Dockerfile) |
| Listen on all addresses, on the port that the variable `PORT` names | `server.listen(port, "0.0.0.0")` |
| Answer 200 at one path when it is ready | `/healthz`, and the page itself |
| Run as an ordinary user, and write only to `/tmp` | It writes nothing |
| End when it gets the signal `SIGTERM` | The last lines of [server.mjs](server.mjs) |

The variable `APP_COMMIT` holds the commit that was built.

## Put it online

In the portal, choose **New service**, then **Your own app**, and enter `tejas-ae/idp-example-app`. The other fields can stay as they are.

To release a change, push a commit to `main` and press **Release** in the portal.

## Try it on your machine

These are the limits that the platform uses, so an app that works here also works there:

```sh
docker build -t example .
docker run --rm -p 8080:8080 -e PORT=8080 --user 10001:10001 \
  --read-only --tmpfs /tmp --cap-drop ALL --memory 256m example
```

Then open http://127.0.0.1:8080.

## An app that is not accepted

The branch `broken` listens on `127.0.0.1`. Nobody outside the container can reach it, so the platform refuses it before anything is created and says why.
