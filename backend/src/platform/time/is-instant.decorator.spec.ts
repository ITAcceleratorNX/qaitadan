import { validateSync } from 'class-validator';
import { IsInstant } from './is-instant.decorator';
class Input {
  @IsInstant() at!: string;
}
describe('Момент времени для HTTP', () => {
  it.each([
    '2026-12-02T08:00:00Z',
    '2026-12-02T13:00:00+05:00',
    '2026-12-02T08:00:00.123Z',
  ])('принимает %s', (at) => {
    expect(validateSync(Object.assign(new Input(), { at }))).toHaveLength(0);
  });
  it.each([
    '2026-02-30T08:00:00Z',
    '2026-12-02',
    '2026-12-02T08:00:00',
    '2026-12-02T08:00:60Z',
    '2026-12-02T08:00:00+99:99',
    null,
    42,
  ])('отклоняет несуществующий или неоднозначный момент %s', (at) => {
    expect(validateSync(Object.assign(new Input(), { at }))).toHaveLength(1);
  });
});
