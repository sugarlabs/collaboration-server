# Server for the Collaboration Project

## How to run this server locally

### Set up using manual Method

1. First either download this repo or Clone it locally ( btw I prefer cloning the repo )
2. cd into the repo ( make sure you are in the `collaboration-server` repo )
3. run `npm install`
4. run `npm run server`
5. Congrats! You socket server is running on PORT `8080`

### Set up using Docker

> Note: Please make sure you have Docker installed and running on your machine.

1. First either download this repo or Clone it locally.
2. cd into the repo ( make sure you are in the `collaboration-server` repo )
3. run `docker build -t collaboration-server .` in the root folder.
4. Once the build process is completed, run `docker compose up` in the root folder.
5. Open http://localhost:8080/test. You should see `{"ok":true}`.

To use a different host port, set `PORT=9090` in the project's `.env` file
and run `docker compose up` again. Open http://localhost:9090/test to check
the connection. The server still listens on port 8080 inside the container.

## Message size limit

Messages from a client can be up to 10 MB. To change the limit, set `MAX_MESSAGE_BYTES` (in bytes) in the environment or in a `.env` file.

## How to run the tests

Run `npm install`, then `npm test`.
