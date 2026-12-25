/**
 * §229: what is coming down on a map. The DM picks it, it stays with the
 * scene, and it is a picture: no rule reads it.
 */
export const WEATHERS = [
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
  { id: 'mist', label: 'Mist' },
  { id: 'ash', label: 'Falling ash' },
] as const;

export type Weather = (typeof WEATHERS)[number]['id'];

/** Off the wire or out of storage it is any word at all. */
export const isWeather = (v: unknown): v is Weather => WEATHERS.some((w) => w.id === v);
