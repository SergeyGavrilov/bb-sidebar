---
name: project-sidebar
description: Help configure the Project Sidebar thread list in bb or explain its filters.
---

Select Project Sidebar in Settings → Appearance or run
`bb settings ui set sidebar.threadListProvider sidebar/projects` when the user asks to enable it.
To return to bb's bundled list, select Thread list or set the value to `thread-list/thread-list`.

The controls beside Recent filter all visible, unarchived threads. Blue shows working
threads, orange shows requests for input or approval, green shows unread
threads, and the star shows bb pins. Click the selected
counter again to clear the filter. Clicking a row's star changes the thread's pin
in bb. Right-click a thread for bb's actions.

The Activity waveform opens a panel of waiting threads, active agents and up
to three recently completed turns. Click a row to navigate. Active rows show
elapsed time. The panel and preview show the current operation if available.
A thin context meter appears above 70% usage and turns orange at 90%.

Hovering freezes automatic sorting while statuses continue to update. Scroll
positions are saved per project, mode and filter for the window session.
Pin projects with the pushpin in the header. Drag a header above or below
another in the same pinned or unpinned group. Reset project order in Recent
settings restores activity sorting and preserves pins. Project pins and
ordering stay local and are independent of bb thread pins.

Enable Group by worktree in Recent settings to group two or more siblings
sharing a git worktree inside each project. This is off by default. Recent
stays flat. Children in the parent worktree stay under their parent. Click
a branch header to collapse the group. Counts and activity remain visible.
Hover or tab into a branch header and click + to open the new thread composer
in that worktree, even when collapsed. Compact clients always show the button.
The plugin remembers collapsed groups and temporarily reveals a selected
thread's group. This setting is independent of the bundled Thread list.

Focus beside Recent shows working, unread, pinned and input-blocked threads
across projects and the current project's tree. Auto-collapse projects in
Recent settings keeps only one project expanded. Both default to off.

Hover over a title for 500 ms to preview the branch, model (or provider) and
latest message excerpt. Hover or tab into a desktop row for pin, archive and
the host menu. Compact clients use long-press for the menu.

Working dots pulse in place, including the Recent counter and collapsed projects.
Turn off Pulse activity in Recent settings for static dots. On desktop, status marks share the pin slot and give way to the star on row
hover or keyboard focus. Pinned rows without status always show the filled star.
The slot is on the right in Recent, project and worktree rows. Compact clients stack status above the star.

Orange means input required, red means a failed turn or send, violet means
queued work, and a pencil means a draft. Collapsed projects summarize these
states along with working and unread indicators.

Click the project icon or right-click its name to edit the icon and background
independently. Random returns that field to automatic selection. The sidebar
remembers each choice locally. Manual choices take priority. Automatic choices
use free options before reusing a symbol or color.

The sliders beside Recent set its length and expand or collapse all projects.
These choices stay in local storage on this client. The plugin has no server
settings or custom commands. Navigation, search, and the footer belong to bb.
