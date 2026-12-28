# Blocks of your own

A block is a small working thing that stands in a note: a countdown, a score, a wheel to spin. Ten come with Ironleaf, and
you can write more. Each one is an ordinary note in your `Blocks` folder, so you can read it, change it and give it to
somebody.

## Put one in a note

Type `/` and the name of a block, or open **Blocks of your own** from Ctrl+K and press **Put it in a note**.

What you do in a block is kept in the note as a few lines anybody can read:

````markdown
```block Score
Us: 12
Them: 9
```
````

Open the note in another app and those lines are what you see.

## Write one

1. Press **New block** on the page. A small counter that works is there to start from.
2. Change the code on the left. The block on the right follows as you type, and a line that is wrong is marked and explained.
3. Give it a name and a sentence that says what it is for.

A block is up to four parts, each between its own marks. Any but the first can be left out.

| Part | What it holds |
| --- | --- |
| `block` | The lines a new one starts with, such as `Count: 0` |
| `html` | What is on the page |
| `css` | How it looks. Ironleaf's own colours, letters and spaces are there by name: `var(--ink)`, `var(--leaf)`, `var(--head)`, `var(--s-3)` |
| `js` | What it does |

This is a whole one:

`````markdown
# Glasses of water

How many you have had today.

```block
Glasses: 0
```

```html
<button id="more" class="main">One more</button> <output id="n"></output>
```

```js
const n = document.getElementById('n');
document.getElementById('more').onclick = () => block.set('Glasses', Number(block.get('Glasses', 0)) + 1);
block.onChange(() => { n.textContent = block.get('Glasses', 0); });
```
`````

## What a block can do

| Write | To |
| --- | --- |
| `block.get('Glasses', 0)` | Read one of its lines, or the second value if there isn't one |
| `block.set('Glasses', 3)` | Change a line, or add it. `null` takes it away |
| `block.rename('Us', 'Reds')` | Give a line another name |
| `block.lines()` | Read them all, as pairs of a name and a value |
| `block.onChange(fn)` | Run `fn` now, and again after every change |
| `block.canEdit` | Know whether the note may be changed |
| `block.dark`, `block.calm`, `block.locale` | Follow the look, the wish for less movement, and the language |

Undo in the note undoes what a block did.

## What a block can't do

It can't reach the internet, your files or your notes. It can't open a window, keep anything of its own or send a form.
All it can change is its own few lines.

A block somebody gives you shows only its lines until you press **Let it run** on this PC. You can see its code first. If the
code is changed outside Ironleaf, even by one letter, it asks again.

## With the AI on

Say what you want in the box at the top of the page: "a tally of birds seen, with a chart by week". The block is written and
running for you to look at before anything is kept.

How blocks are written in a file, down to the last mark, is in [How a note is written](FORMAT.md#blocks-of-your-own).
