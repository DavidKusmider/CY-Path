// The victory: the name of the winner lands on the board, and small fences and cells fall on the page
import { hasMotion } from './board-base.js';
import { element } from './ui.js';

const SHOWN = 3400;
const NB_PIECES = 150;
const GRAVITY = 900;

let stop = () => {};
export const stopParty = () => stop();

/**
 * @param text Who wins
 * @param color Name of the color of the winner
 */
export function celebrate(text, color, withConfetti) {
  stop();
  if (!hasMotion()) return;
  const title = element('p', { className: 'victory', ariaHidden: 'true' });
  title.dataset.color = color;
  // Words stay whole when the line is too long, and each letter lands after the one before
  const words = text.split(' ').map(word => element('span', {}, ...[...word].map(letter => element('b', { textContent: letter }))));
  title.append(element('span', { className: 'plate' }, ...words.flatMap((word, i) => (i ? [' ', word] : [word]))));
  title.querySelectorAll('b').forEach((letter, i) => letter.style.setProperty('--delay', `${250 + i * 35}ms`));
  document.querySelector('#game .place').append(title);
  const stopRain = withConfetti ? rain(color) : () => {};
  const timer = setTimeout(() => title.remove(), SHOWN);
  stop = () => {
    clearTimeout(timer);
    title.remove();
    stopRain();
    stop = () => {};
  };
}

/** The pieces come from both bottom corners of the board, go up, then fall */
function rain(color) {
  const canvas = element('canvas', { className: 'confetti', ariaHidden: 'true' });
  const pen = canvas.getContext('2d');
  if (!pen) return () => {};
  const [width, height] = [innerWidth, innerHeight];
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  document.body.append(canvas);
  const style = getComputedStyle(document.documentElement);
  const colors = [`--${color}`, `--${color}`, '--c1', '--c2', '--c3'].map(name => style.getPropertyValue(name).trim());
  const box = document.getElementById('game-board').getBoundingClientRect();
  const between = (min, max) => min + Math.random() * (max - min);
  const pieces = Array.from({ length: NB_PIECES }, (_, i) => {
    const isLeft = i % 2 === 0;
    const isFence = i % 3 === 0;
    const size = between(9, 15);
    return {
      x: isLeft ? box.left : box.right, y: Math.min(box.bottom, height) - 20, start: between(0, 0.45),
      vx: between(0.05, 0.75) * Math.max(box.width, 320) * (isLeft ? 1 : -1), vy: -between(0.75, 1.25) * Math.sqrt(2 * GRAVITY * height * 0.62),
      angle: between(0, 6), spin: between(-7, 7), tumble: between(4, 10),
      width: isFence ? size * 2.6 : size, height: isFence ? size * 0.5 : size, color: isFence ? '#fff2da' : colors[i % colors.length],
    };
  });
  const begin = performance.now();
  let frame;
  const end = () => {
    cancelAnimationFrame(frame);
    canvas.remove();
  };
  const draw = now => {
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    let isFalling = false;
    for (const piece of pieces) {
      const time = (now - begin) / 1000 - piece.start;
      const y = piece.y + piece.vy * time + GRAVITY * time * time / 2;
      if (y < height + 40) isFalling = true;
      if (time < 0 || y > height + 40) continue;
      pen.save();
      pen.translate(piece.x + piece.vx * time * (1 - Math.min(time, 3) * 0.12), y);
      pen.rotate(piece.angle + piece.spin * time);
      pen.scale(1, Math.cos(piece.tumble * time)); // It turns in the air
      pen.fillStyle = piece.color;
      pen.beginPath();
      pen.roundRect(-piece.width / 2, -piece.height / 2, piece.width, piece.height, 3);
      pen.fill();
      pen.restore();
    }
    if (isFalling) frame = requestAnimationFrame(draw);
    else end();
  };
  frame = requestAnimationFrame(draw);
  return end;
}
