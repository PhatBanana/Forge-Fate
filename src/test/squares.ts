/** §225: how many squares the map draws under a selector. One path covers many. */
export const squaresIn = (selector: string): number =>
  [...document.querySelectorAll(selector)].reduce((sum, el) => sum + Number(el.getAttribute('data-squares')), 0);
