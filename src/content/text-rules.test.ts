import { describe, expect, it } from 'vitest';

import { checkText } from './text-rules';

const matches = (text: string) => checkText(text).map((violation) => violation.match);

describe('checkText: wording', () => {
  it.each([
    ['Мы подберём репетитора', ['Мы', 'подберём']],
    ['Наши репетиторы', ['Наши']],
    ['Пишите нам, у нас пробное', ['нам', 'нас']],
    ['Команда центра', ['Команда', 'центра']],
    ['В нашем центре', ['нашем', 'центре']],
    ['Центр подготовки и защиты', ['Центр']],
    ['Сайт подберёт репетитора', ['подберёт']],
    ['Онлайн-школа', ['школа']],
    ['Компания PuzzleUp', ['Компания']],
    ['Гарантируем результат', ['Гарантируем']],
    ['Поймёт с первого раза', ['с первого раза']],
    ['Опытный преподаватель и педагог', ['педагог', 'Опытный преподаватель']],
    ['Находим пробелы и решаем задачи', ['Находим', 'решаем']],
    ['© PuzzleUp', ['© PuzzleUp']],
  ])('flags «%s»', (text, expected) => {
    expect(matches(text).sort()).toEqual([...expected].sort());
  });

  it.each([
    'Перед первым занятием репетитор просит подтвердить, что ребёнок учится в школе',
    'справку из школы или дневник',
    'Репетитор находит пробелы',
    'Разбор заданий прошлых лет',
    'Математика · 5–11 класс',
    'мысль, умыть, монашка, насос, намного', // «мы», «наш», «нас» – только отдельным словом
    'Я нашёл подход к ребёнку',
    'Подготовка к централизованному тестированию',
    'Подберу задачи под уровень ребёнка',
    'жалоба в Национальный центр защиты персональных данных',
  ])('allows «%s»', (text) => {
    expect(checkText(text).filter((violation) => violation.kind === 'wording')).toEqual([]);
  });

  it('lets a quote speak as «мы» but keeps guarantees and typography', () => {
    const quote = (text: string) =>
      checkText(text, { quote: true }).map((violation) => violation.match);
    expect(quote('Мы с сыном довольны, наша школа далеко')).toEqual([]);
    expect(quote('Гарантирую, ребенок поймёт')).toEqual(['Гарантирую', 'ребенок']);
  });
});

describe('checkText: typography', () => {
  it('flags a hyphen or em dash used as a dash and straight quotes', () => {
    expect(
      checkText('Пробное - бесплатно — и "без оценок"').map((violation) => violation.kind),
    ).toEqual(['typography', 'typography', 'typography', 'typography']);
  });

  it('allows en dash, «ёлочки», hyphenated words and Markdown lists', () => {
    expect(checkText('Онлайн-занятия – «Налог на профессиональный доход»\n- пункт списка')).toEqual(
      [],
    );
  });
});

describe('checkText: ranges, «ё» and no-break spaces', () => {
  it.each([
    ['Математика · 5 – 9 класс', '5 – 9'],
    ['Еще одно занятие', 'Еще'],
    ['Ребенок понял тему', 'Ребенок'],
    ['Все равно непонятно', 'Все равно'],
    ['Пробное – 0 BYN', '0 BYN'],
    ['Заявка № 12', '№ '],
  ])('flags «%s»', (text, expected) => {
    expect(matches(text)).toEqual([expected]);
  });

  it('allows a tight range, «ё» and no-break spaces', () => {
    expect(checkText('Ещё 5–9 класс, ребёнок, учёба, всё равно, 40 BYN, № 12')).toEqual([]);
  });
});
