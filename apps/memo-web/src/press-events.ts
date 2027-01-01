/** 押し続けた Enter の繰り返しは、ボタンを押したことにしない */
import type { KeyboardEvent } from 'react';

export const ignoreRepeatedEnter = (event: KeyboardEvent): void => {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
};
