import { useTranslation } from 'react-i18next';
import type { RangeChart } from '@pokermate/trainer';
import { spotText } from './preflop';

/** A preflop chart's spot in words, in the player's language. */
export function useSpotText() {
  const { t } = useTranslation();
  return (chart: RangeChart) => {
    const s = spotText(chart);
    return t(s.key, {
      ...s.values,
      pos: t(`positions.${s.values.pos}`),
      opener: s.values.opener ? t(`positions.${s.values.opener}`) : '',
    });
  };
}
