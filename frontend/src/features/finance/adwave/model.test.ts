import { blank, labels } from './model';

describe('новая схема AdWave', () => {
  it('у таргетолога все проектные компоненты, включая суммы «если клиент ушёл», без процента копирайтера', () => {
    const codes = blank('TARGETOLOGIST').components.map((c) => c.code);
    expect(codes).toEqual([
      'FIXED',
      'TIKTOK',
      'RENEWAL',
      'RENEWAL_LEFT',
      'TEMP_RENEWAL',
      'QUALITY_MAX',
      'QUALITY_LEFT',
      'THIRD_PERIOD',
      'KPI_PERCENT',
    ]);
    expect(codes.every((code) => labels[code])).toBe(true);
    expect(
      blank('TARGETOLOGIST').components.every(
        (c) => c.state === 'NEEDS_CLARIFICATION',
      ),
    ).toBe(true);
  });
  it('у копирайтера проектных компонентов нет: процент согласуется лично', () => {
    expect(blank('COPYWRITER').components).toEqual([]);
  });
});
