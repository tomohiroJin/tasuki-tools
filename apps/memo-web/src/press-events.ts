/** 押し続けた Enter の繰り返しは、ボタンを押したことにしない */
export const ignoreRepeatedEnter = (event: { key: string; repeat: boolean; preventDefault: () => void }): void => {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
};
