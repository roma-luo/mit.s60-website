---
id: week6-build
label: WEEK 06 BUILD
title: Week 6 Weekly Build: a Pocket 4 that remembers where I left things
section: week 6
answer: My week six build. My DJI Osmo Pocket 4 became an agent that finds the things I forget on my desk. It is exposed as an MCP server: it looks through the camera, turns the gimbal, zooms, takes a photo, and keeps a memory of where every object was last seen. I ask "where are my keys?" and it looks for them.
tags: [week6, build, pocket 4, dji, camera, gimbal, mcp, memory, embodied agent, device]
keywords: [week 6, week six, sixth week, weekly build, pocket 4, osmo pocket, dji, camera, gimbal, webcam, uvc, bluetooth, ble, mcp, mcp server, tools, pocket buddy, memory, where are my keys, find things, airpods, keys, device, physical device, guard rails]
attachments: [pocket-buddy-demo.mp4, pocket4-desk.mp4, pocket4-architecture.png]
---
# Week 6: A Pocket 4 that remembers where I left things

## 1. Device and objective

The DJI Osmo Pocket 4 is the only device I have at home, and I really do forget where I put things. I wanted it to help me find them.

| Component | Description |
|---|---|
| Device and OS | DJI Osmo Pocket 4 (standard model), a pocket camera on a 3 axis gimbal running DJI's own firmware (a version before V01.04.1216). It is connected to a Windows 11 PC by USB C and Bluetooth LE. |
| Control interface / protocol | USB webcam (UVC): video frames, plus the standard webcam pan / tilt / zoom controls. Writing UVC pan moves the gimbal to that yaw angle in degrees, tilt moves about 1° per unit, and zoom is the zoom factor × 100. Bluetooth LE (DJI's DUML protocol, documented by the OpenCine project): pairing works and the camera streams its attitude and battery level, but gimbal and zoom commands are silently ignored, with or without USB. So BLE is only used for telemetry. The camera's "USB/OTG" mode shows up as a storage device with no video, so it has to be in Webcam mode. |
| Objective | Help me find things I forget on my desk: I ask "where are my keys?" and it looks for them. Another objective: it could watch my daily habits and come to know me better, because people do not always fully understand their own behaviour. |
| State (S) | Gimbal pan and tilt, zoom level, what is on the desk and where, the memory database (sightings and appeared / disappeared events), battery, camera mode (Webcam or USB/OTG). |
| Observations (O) | Can observe: live 1080p frames, 4K stills, the current gimbal pose, battery and attitude over BLE, and the memory: when and where an object was last seen, from which camera pose, and whether a hand was seen when it disappeared. Inaccessible: anything outside the allowed range (pan ±35°, tilt ±15° from the desk view), what happens between the 5 second memory samples (the hand was missed in 2 of 3 T3 runs), the SD card, the camera menus, and functions that only work over Wi Fi (recording, panorama, subject tracking). |
| Actions (A) | recenter, look_around (home, 20° left, 20° right), point_at a box in an image, zoom 1 to 2×, take_photo (a 4K still). Every action goes through guard rails, and the agent cannot send raw commands. |
| Transitions | point_at and look_around turn the gimbal smoothly (peak 40°/s, pan first, then tilt); zoom changes in a separate step. When a person moves an object, the scene changes, and the memory records "appeared" or "disappeared" only between two frames without hands, taken from the same pose. The camera returns home by itself 2 minutes after the last action. Unplugging the camera resets the gimbal to level. |
| Completion and control | Done when there is a photo with the object in it, or, if the object is gone, when it says when and where it was last seen and points the lens there. At most 12 tool calls per question. Near the edge of the range, the object can end up at the side of the photo. Needs my approval: the camera only really moves in live mode, which has to be switched on explicitly. I confirmed the physical setup before each live session. Any new command, and any change to the allowed range (pan ±20° to ±35°), needed my approval. |

## 2. How the agent observes and acts (MCP)

The camera is exposed as an MCP server (mcp_server.py, stdio transport). Any MCP client can connect to it: Claude Code, Claude Desktop, the MCP Inspector, my evaluation script agent_eval.py, and the Pocket Buddy web page. The last two run a small tool loop with Claude Sonnet 5.5.

1. Observe. get_frame returns the current view and the gimbal pose. get_camera_status adds battery and the allowed range. search_memory returns when and where an object was last seen. The memory is built inside the server: every 5 seconds, if the view has changed, a vision model lists the objects in the frame, and the server stores them in SQLite together with "appeared" / "disappeared" events.
2. Act. look_around, point_at, zoom, take_photo and recenter. Every call goes through guard rails (range, rate, smooth motion) to a single UVC write function that logs each write. Nothing moves unless live mode is on.
3. Observations decide the next action. The agent looks first and scans if it cannot see the object. Then it points at the box it found, zooms in only if the object is near the center, and takes a photo. If the object is nowhere in view, it asks the memory and points the lens at the spot where the object was last seen.

Why the webcam controls instead of imitating a person: the Pocket 4 is normally operated through its touch screen or the DJI Mimo app. The standard webcam controls already move the gimbal and the zoom directly, so the agent does not have to tap buttons. The Bluetooth command path from DJI's app protocol was tested and ignored by this camera.

Guard rails, as built: pan ±35°, tilt ±15°, zoom 1 to 2×, at least 1 s between actions and at most 20 actions a minute, a smooth glide at 40°/s, and an automatic return home after 2 minutes. Writes are dry run by default and every write is logged.

![Architecture: how the agent observes and acts through MCP](pocket4-architecture.png)

## 3. Code

The code lives in pocket_agent: installing with uv, connecting the MCP server to Claude Code, Claude Desktop or the MCP Inspector, the tool list, the guard rails and the known limitations. Safety rules are in CLAUDE.md, the probe evidence in capabilities.md, and the AI use log in AI_USAGE.md.

## Demo

Two recordings: the Pocket Buddy web page answering "where are my keys?" (pocket-buddy-demo), and the camera itself on my desk, seen from above, turning to look (pocket4-desk).
