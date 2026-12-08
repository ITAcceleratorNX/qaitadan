import { matchingRateTiers } from './role-rate-cards.service';

const tiers = [
  {
    fromVolume: '0.000',
    toVolume: '45.000',
    fromInclusive: true,
    toInclusive: true,
    rate: '3500.00',
  },
  {
    fromVolume: '45.000',
    toVolume: '60.000',
    fromInclusive: false,
    toInclusive: true,
    rate: '5500.00',
  },
  {
    fromVolume: '60.000',
    toVolume: null,
    fromInclusive: false,
    toInclusive: false,
    rate: '7500.00',
  },
];

describe('matchingRateTiers', () => {
  it('matches exactly one tier at the shared boundary', () => {
    expect(matchingRateTiers(tiers, '45')).toEqual([tiers[0]]);
  });

  it('matches the next tier immediately above an excluded boundary', () => {
    expect(matchingRateTiers(tiers, '45.001')).toEqual([tiers[1]]);
  });

  it('matches no tier immediately above a closed upper endpoint', () => {
    expect(matchingRateTiers(tiers, '60.001')).toEqual([tiers[2]]);
  });
});
