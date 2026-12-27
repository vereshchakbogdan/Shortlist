import type { Kind, Visibility } from '../../shared/types.ts'

export const KIND_LABEL: Record<Kind, string> = {
  movie: 'Фильмы',
  tv: 'Сериалы',
  music: 'Музыка',
  book: 'Книги',
  game: 'Игры',
  other: 'Другое',
}

export const SEARCH_HINT: Record<Kind, string> = {
  movie: 'Название фильма',
  tv: 'Название сериала',
  music: 'Исполнитель, альбом или трек',
  book: 'Название или автор',
  game: 'Название игры',
  other: 'Что добавить',
}

/** What the second line of a hand-typed entry usually holds. */
export const SUBTITLE_HINT: Record<Kind, string> = {
  movie: 'Год или режиссёр',
  tv: 'Год или сезон',
  music: 'Исполнитель',
  book: 'Автор',
  game: 'Платформа или год',
  other: 'Уточнение',
}

export const VISIBILITY_LABEL: Record<Visibility, string> = {
  public: 'Всем',
  link: 'По ссылке',
  private: 'Только мне',
}

export const SCORE_WORD = [
  'Без оценки', 'Кошмар', 'Очень плохо', 'Плохо', 'Так себе', 'Средне',
  'Неплохо', 'Хорошо', 'Отлично', 'Великолепно', 'Шедевр',
]

const rules = new Intl.PluralRules('ru')
type Forms = [one: string, few: string, many: string]

export function plural(n: number, [one, few, many]: Forms) {
  const form = rules.select(n)
  return form === 'one' ? one : form === 'few' ? few : many
}

export const RATINGS: Forms = ['оценка', 'оценки', 'оценок']
export const LISTS: Forms = ['список', 'списка', 'списков']
export const FOLLOWERS: Forms = ['подписчик', 'подписчика', 'подписчиков']
export const ENTRIES: Forms = ['запись', 'записи', 'записей']
