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
4. Once the build process is completed, run `docker-compose up` in the root folder.
5. Congrats! You socket server is running on PORT `8080`


## Message size limit

Messages from a client can be up to 10 MB. To change the limit, set `MAX_MESSAGE_BYTES` (in bytes) in the environment or in a `.env` file.

## Socket events

Music Blocks and this server talk through these Socket.IO events. If you change what an event sends, the Music Blocks client has to change too.

### From Music Blocks to the server

| Event | Data | What the server does |
| --- | --- | --- |
| `joinRoom` | `{ room_id, name }` | Adds the user to the room. `room_id` must be a string that is not blank. |
| `mouse-move` | `{ room_id, x, y, scrollx, scrolly }` | Sends the cursor position to the other users in the room. |
| `new-block-added` | `{ room_id, update }` | Sends `update` to the other users in the room. |
| `new-block-deleted` | `{ room_id, update }` | Same as above. |
| `block-moved/connected/disconnected` | `{ room_id, update }` | Same as above. |
| `block-value-updated` | `{ room_id, update }` | Same as above. |
| `exit-collaboration` | `{ room_id }`, or only the room id | Removes the user from the room. |

`update` is the whole project after the change, as a JSON string, not only the block that changed.

### From the server to Music Blocks

| Event | Data | Sent to |
| --- | --- | --- |
| `add-existing-names` | `[{ id, name }, ...]`, everyone in the room | The user who joined |
| `existing-cursor` | `[{ id }, ...]`, everyone in the room | The user who joined |
| `add-new-name` | `{ id, name }` of the user who joined | The other users in the room |
| `new-cursor` | `{ id }` of the user who joined | The other users in the room |
| `mouse-move` | `{ socket_id, x, y, scrollx, scrolly }` | The other users in the room |
| The four project events above | `update` | The other users in the room |
| `exit-collaboration` | `[id, ...]`, everyone in the room | The user who is leaving |
| `remove-cursor` | `id` of the user who left or lost the connection | The users still in the room |

Every `id` and `socket_id` is a Socket.IO socket id. "Everyone in the room" includes the user who gets the list.

## How to run the tests

Run `npm install`, then `npm test`.
