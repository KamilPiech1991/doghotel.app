import type { TextStyle } from 'react-native';

export const colors = {
  green: '#075B39',
  greenDark: '#04432A',
  soft: '#EDF5F0',
  softHover: '#DDEEE3',
  secondary: '#DDEBE2',
  track: '#DFEBE4',
  ink: '#182C23',
  muted: '#3F5248',
  bg: '#F1F6F2',
  line: '#E3ECE6',
  inputBorder: '#6F8578',
  disabled: '#DFE2DF',
  disabledText: '#4C5A52',
  red: '#B3261E',
  redDark: '#8E1C16',
  redSoft: '#FBE9E7',
  amber: '#FFD66B',
  amberSoft: '#FFE9AE',
  amberDark: '#F2B632',
  warning: '#7A4300',
  callBg: '#E0EDFF',
  callHover: '#CFE1FF',
  callInk: '#17409F',
  white: '#FFFFFF',
};

/** Grubości pisma: lekkie, nagłówki tylko odrobinę mocniejsze. */
export const weight = { regular: '400', medium: '440', bold: '520' } as unknown as Record<'regular' | 'medium' | 'bold', TextStyle['fontWeight']>;

/** Delikatne cienie zamiast konturów. */
export const cardShadow = '0 1px 3px rgba(16,40,28,0.08), 0 6px 20px rgba(16,40,28,0.07)';
export const buttonShadow = '0 1px 3px rgba(16,40,28,0.10), 0 5px 16px rgba(16,40,28,0.08)';
export const footerShadow = '0 -4px 20px rgba(16,40,28,0.10)';
export const popShadow = '0 4px 10px rgba(16,40,28,0.12), 0 20px 56px rgba(16,40,28,0.24)';
