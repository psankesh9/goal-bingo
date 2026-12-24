# Goal Bingo

A bingo card for a year of goals. Live at https://psankesh9.github.io/goal-bingo/

- Each square is a goal sentence you fill in, with an optional link to where it happens.
- Check a square off, add photos to it, and get a ready-made message to send to a friend.
- Drag a square onto another to swap them (on a phone: press and hold, then drag).
- A full row, column or diagonal is a bingo, and wins the prize you set at the top.
- Share your board as a link. Friends can view it, add your goals to their own board, or start a blank one.
- At the end of the year, turn every finished goal and photo into a recap video (MP4).

## How it works

It is a static site: plain HTML, CSS and JavaScript, no build step and no server.
Each person's board is saved in their own browser (`localStorage` for the board, IndexedDB for photos and the recap video).
A share link carries a compressed snapshot of the board's text in the URL itself, so nothing is uploaded anywhere.
Settings has a backup file for keeping the board safe or moving it to another device.

The recap video is drawn on a canvas and encoded in the browser with WebCodecs and [mp4-muxer](https://github.com/Vanilagy/mp4-muxer).

## Run it locally

Open `index.html` in a browser. `index.html#demo` shows an example board that saves nothing.
