---
name: project-sidebar
description: Help configure the Project Sidebar thread list in bb or explain its filters.
---

Select Project Sidebar in Settings → Appearance or run
`bb settings ui set sidebar.threadListProvider sidebar/projects` when the user asks to enable it.
To return to bb's bundled list, select Thread list or set the value to `thread-list/thread-list`.

The controls beside Recent filter all visible, unarchived threads. Blue shows working
threads, green shows unread threads, and the star shows bb pins. Click the selected
counter again to clear the filter. Clicking a row's star changes the thread's pin
in bb. Right-click a thread for bb's actions.

Click the project icon or right-click its name to edit the icon and background
independently. Random returns that field to automatic selection. The sidebar
remembers each choice locally. Manual choices take priority. Automatic choices
use free options before reusing a symbol or color.

The sliders beside Recent set its length and expand or collapse all projects.
These choices stay in local storage on this client. The plugin has no server
settings or custom commands. Navigation, search, and the footer belong to bb.
