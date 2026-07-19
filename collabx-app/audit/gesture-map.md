# Gesture Map
> Every touch/pointer/swipe/drag handler. file:line, element, axis, stopPropagation/preventDefault, parent conflict risk.
> Baseline: ff8ef150bb4fd8d7aed6441936388aa1d8d2eb63

| file:line | element | handler | axis | stopProp? | preventDefault? | parent risk |
|---|---|---|---|---|---|---|
| src/app/(app)/discover/page.tsx:678 | top card div | onPointerDown | X+Y | no | no | none — topmost interactive element |
| src/app/(app)/discover/page.tsx:698 | top card div | onPointerMove | X+Y | no | no | DOM transforms direct; may conflict with outer scroll if ever nested |
| src/app/(app)/discover/page.tsx:739 | top card div | onPointerUp | X+Y | no | no | triggers swipe commit or photo carousel tap |
| src/app/(app)/discover/page.tsx:667 | document | keydown (ArrowRight/Left/Up/Down) | — | no | no | global; could conflict with any focusable input |
| src/app/(app)/chat/page.tsx:692 | conversation row div | onTouchStart | X | no | no | Y-scroll parent (conversation list) |
| src/app/(app)/chat/page.tsx:692 | conversation row div | onTouchMove | X | no | no | Y-scroll parent; direct DOM transform during move |
| src/app/(app)/chat/page.tsx:692 | conversation row div | onTouchEnd | X | no | no | dx < -40 reveals delete; dx > 20 after swipe closes |
| src/app/(app)/chat/page.tsx:800 | archived conversation row | onTouchStart | X | no | no | same pattern as active rows; same Y-scroll conflict |
| src/app/(app)/chat/page.tsx:800 | archived conversation row | onTouchMove | X | no | no | direct DOM transform |
| src/app/(app)/chat/page.tsx:800 | archived conversation row | onTouchEnd | X | no | no | reveals delete button |
| src/app/(app)/profile/page.tsx:~450 | shutter button (StoryCreatorPanel) | onPointerDown | — | no | no | starts holdTimerRef (300ms) for video record vs tap-to-photo |
| src/app/(app)/profile/page.tsx:~450 | shutter button (StoryCreatorPanel) | onPointerUp | — | no | no | if timer not fired → captureFromCamera(); else stopVideoRecording() |
| src/app/(app)/profile/page.tsx:~450 | shutter button (StoryCreatorPanel) | onPointerLeave | — | no | no | same as PointerUp — stops recording if in progress |
| src/app/(app)/profile/page.tsx:1333 | avatar image | onPointerDown | — | no | no | starts lpTimerRef (500ms) for long-press vs short-tap |
| src/app/(app)/profile/page.tsx:1333 | avatar image | onPointerUp | — | no | no | if lpTimer not fired → open avatar sheet or stories |
| src/app/(app)/profile/page.tsx:1333 | avatar image | onPointerLeave | — | no | no | clears lpTimer |
| src/app/(app)/profile/page.tsx:1333 | avatar image | onPointerCancel | — | no | no | clears lpTimer |
| src/app/(app)/profile/page.tsx:1108 | BottomSheet menu | swipe-down dy>80 | Y | — | — | dy measured from pointerdown; >80px closes sheet |
| src/app/(app)/profile/page.tsx:1798 | TokenShopSheet | swipe-down dy>80 | Y | — | — | same pattern as BottomSheet; dy>80 closes |
| src/app/(app)/profile/[id]/page.tsx:767 | inline card photo viewer | tap left-third / right-third zones | X | no | no | left → prev, right → next; no drag — discrete tap zones |
| src/app/(app)/feed/page.tsx:1469 | feed container | IntersectionObserver (threshold 0.7) | Y (scroll) | — | — | scroll-snap handles; observer only autoplay/pause |
| src/app/(app)/feed/page.tsx:1157 | video element | tap (handleVideoTap) | — | no | no | play/pause toggle + tapAnim |
| src/app/(app)/roster/page.tsx:62 | StoryCircle div | onPointerDown | — | no | no | starts 500ms longPress timer |
| src/app/(app)/roster/page.tsx:62 | StoryCircle div | onPointerUp | — | no | no | if timer not fired → onTap(); else onLongPress() |
| src/app/(app)/roster/page.tsx:62 | StoryCircle div | onPointerCancel | — | no | no | clears timer |
| src/components/StoryViewer.tsx:152 | fullscreen overlay | onTouchStart | X+Y | no | no | records startX/Y, startTime; initiates gesture classification |
| src/components/StoryViewer.tsx:152 | fullscreen overlay | onTouchEnd | X+Y | no | no | swipe-down (dy>80, \|dy\|>\|dx\|) → onClose(); left 30% tap → goBack(); right tap → advance(); elapsed<350ms AND \|dx\|<30 AND \|dy\|<30 |
| src/components/MediaViewer.tsx:94 | image item div | onTouchStart | — | no | no | pinchRef: stores dist, baseScale, idx if 2 touches |
| src/components/MediaViewer.tsx:94 | image item div | onTouchMove | — | no | no | 2 touches: scale = baseScale * (newDist/dist), clamped 1–4 |
| src/components/MediaViewer.tsx:94 | image item div | onTouchEnd | — | no | no | clears pinchRef |
| src/components/MediaViewer.tsx:111 | image item div | double-tap (onClick timing) | — | no | no | 300ms window; toggles scale between 1 and 2.5 |
| src/components/MediaViewer.tsx:153 | scroll container | onTouchStart / onTouchEnd (swipe-down) | Y | no | no | dy>80 AND scrollTop<10 → onClose(); conflict with vertical scroll |
| src/components/MediaViewer.tsx:80 | document | keydown (Escape) | — | no | no | desktop close |
| src/components/ReelPlayer.tsx:156 | reel item video | onClick (tap play/pause) | — | no | no | triggers tapAnim + play/pause toggle |
| src/components/ReelPlayer.tsx:266 | reel container | onTouchStart | Y | no | no | records startY |
| src/components/ReelPlayer.tsx:266 | reel container | onTouchEnd | Y | no | no | dy>80 AND scrollTop<10 → onClose() |
| src/components/CommentSheet.tsx:203 | drag handle div | onPointerDown | Y | no | no | records startY for drag |
| src/components/CommentSheet.tsx:203 | drag handle div | onPointerMove | Y | no | no | upward drag >60px → expand (95dvh); downward >100px → close |
| src/components/CommentSheet.tsx:203 | drag handle div | onPointerUp | Y | no | no | commits expand/close decision |
| src/components/CommentSheet.tsx:220 | comment item (long press) | onPointerDown | — | no | no | 500ms timer → setLongPressId |
| src/components/CommentSheet.tsx:220 | comment item (long press) | onPointerUp | — | no | no | clears timer |
| src/components/CommentSheet.tsx:220 | comment item | onContextMenu | — | no | no | desktop equivalent of long-press; shows delete option |
| src/components/BookingPopup.tsx:110 | DrumPicker (date) | onTouchStart | Y | no | no | records startY, startOffset; touchAction:'none' |
| src/components/BookingPopup.tsx:110 | DrumPicker (date) | onTouchMove | Y | no | no | direct rawOffset update |
| src/components/BookingPopup.tsx:110 | DrumPicker (date) | onTouchEnd | Y | no | no | rounds to nearest ITEM_H step |
| src/components/BookingPopup.tsx:110 | DrumPicker (time) | onTouchStart/Move/End | Y | no | no | same as date picker |
| src/components/BookingPopup.tsx:110 | DrumPicker (date) | onMouseDown | Y | no | no | desktop drag fallback |
| src/components/BookingPopup.tsx:110 | DrumPicker (date) | onMouseMove | Y | no | no | direct rawOffset update |
| src/components/BookingPopup.tsx:110 | DrumPicker (date) | onMouseUp / onMouseLeave | Y | no | no | commits and rounds |
| src/components/VideoEditor.tsx:136 | trim scrubber div | onPointerDown | X | no | no | setPointerCapture; drag trims start/end handles |
| src/components/VideoEditor.tsx:136 | trim scrubber div | onPointerMove | X | no | no | updates trimStart or trimEnd as fraction of width |
| src/components/VideoEditor.tsx:136 | trim scrubber div | onPointerUp | X | no | no | releasePointerCapture; commits trim |
| src/components/VideoEditor.tsx:173 | text overlay div | onPointerDown | X+Y | no | no | starts overlay drag; records offsetX/Y |
| src/components/VideoEditor.tsx:173 | text overlay div | onPointerMove | X+Y | no | no | updates overlay x%/y% as % of video rect |
| src/components/VideoEditor.tsx:173 | text overlay div | onPointerUp | X+Y | no | no | commits overlay position |
| src/app/creator/setup/page.tsx:308 | InlineCrop div | onPointerDown | X+Y | no | no | setPointerCapture; starts pan of crop within frame |
| src/app/creator/setup/page.tsx:308 | InlineCrop div | onPointerMove | X+Y | no | no | pans crop offset, clamped to image bounds |
| src/app/creator/setup/page.tsx:308 | InlineCrop div | onPointerUp | X+Y | no | no | releasePointerCapture; commits pan |
| src/app/creator/setup/page.tsx:308 | InlineCrop div | onTouchStart (2-finger) | — | no | no | pinch-to-zoom; records dist, baseScale |
| src/app/creator/setup/page.tsx:308 | InlineCrop div | onTouchMove (2-finger) | — | no | no | scale = baseScale * (newDist/dist) |
| src/app/creator/setup/page.tsx:432 | DrumPicker (month) | onTouchStart/Move/End | Y | no | no | same DrumPicker pattern as BookingPopup |
| src/app/creator/setup/page.tsx:432 | DrumPicker (day) | onTouchStart/Move/End | Y | no | no | — |
| src/app/creator/setup/page.tsx:432 | DrumPicker (year) | onTouchStart/Move/End | Y | no | no | — |
| src/app/(app)/messages/page.tsx:1091 | booking popup | no gesture handlers (height CSS transition) | Y | — | — | bottom-sheet slide-in only; no drag |
| src/app/(app)/browse/page.tsx:78 | city dropdown | onMouseDown (not onClick) | — | no | no | fires before blur; prevents dropdown close when clicking option |
| src/components/layout/BottomNav.tsx:93 | nav item | onClick (gate: __collabxUploading) | — | no | no | if upload in progress → show modal instead of navigate |
