# Design

How the app looks and behaves, so new screens match. Values live in `src/app/globals.css`; why each choice was made is in `DECISIONS.md`.

## Look
- Text on linen. No cards, boxes, gradients or shadows. Space separates sections and hairlines separate rows. Only sheets and toasts have a surface.
- Light and dark follow the device. Use the named colors (`--text`, `--muted`, `--accent`, `--warn`, `--danger`, `--border`); never write a color into a screen.
- Titles and big numbers are serif (`--serif`), everything else is the system font. Nothing is smaller than 11px.
- Green means on target, rust means over. Over also carries a dot, so color is never the only sign.

## Parts
| Part | Use |
|---|---|
| `.row` in `.rows` | One line of a list: text, then a value or an arrow |
| `.btn` | The main action, in words, right-aligned with an arrow. `.btn-ghost` is the quiet one on the left |
| `.btn-solid` | Filled. Only signing in, granting access and deleting for good |
| `.choice` | Switching a view. The current one is underlined, never bold |
| `.input` | A field: one line to write on, label above |
| `Field`, `TextField`, `MacroFields`, `MealSelect` | A label, its field and its problem underneath (`field.tsx`) |
| `Sheet` | Adding or editing. Bottom sheet on a phone, centered dialog on a desktop |
| `UndoToast`, `useUndoDelete` | Undo after a delete. The row comes back if the delete fails (`undo.tsx`) |

## Phone and desktop
One set of screens. Below 64rem (1024px) nothing changes from the phone design; from there up:
- The bottom bar becomes a menu on the left with names beside the icons, Add food first.
- `.columns` puts the two halves of a screen side by side (`.stack` is one half). On a phone they stack in the same order.
- Calendar: month and workouts on the left, numbers, weight and suggestions on the right. Each day shows its date; hovering reads its calories under the month.
- Food: the day's meals left, saved foods and meals right.
- History: the heat map with the picked day beside it, then the three charts in a row.
- Weight: numbers, form and chart left, recent weigh-ins right.
- Settings: the list stays on the left and the open page is beside it.
- Calendar, Food, History and Settings fit a 1440 × 800 window without scrolling at everyday amounts of data.

## Rules
- Touch targets are 44px. Text contrast is at least 4.5:1 in both modes.
- Hover changes color or adds an underline (160ms) and only with a mouse. Nothing moves on hover, loading or selection.
- Nothing is reachable only by hover, swipe or drag.
- A save that fails says so beside what was typed and keeps it. Wrap every save in `attempt` or `attemptForm`; a bare server action with no signal replaces the whole screen.
- Motion is 160–250ms and stops when the device asks for reduced motion.
- Tailwind classes can't override the plain classes in `globals.css` (they sit in a lower layer). To hide a `.btn` or `.text-btn` at one size, wrap it.
