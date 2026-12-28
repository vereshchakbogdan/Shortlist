import type { Kind, SearchKind, User } from '../../shared/types.ts'

export const KIND_LABEL: Record<Kind, string> = {
  movie: 'Фильмы',
  tv: 'Сериалы',
  music: 'Музыка',
  book: 'Книги',
  game: 'Игры',
  other: 'Другое',
}

/** The choice above the search field; films and series share one catalogue and one chip. */
export const SEARCH_LABEL = { screen: 'Кино', music: 'Музыка', book: 'Книги', other: 'Другое' }

export const SEARCH_HINT: Record<SearchKind, string> = {
  screen: 'Фильм или сериал',
  movie: 'Название фильма',
  tv: 'Название сериала',
  music: 'Исполнитель, альбом или трек',
  book: 'Название или автор',
  game: 'Название игры',
  other: 'Что добавить',
}

export const POPULAR_LABEL: Record<SearchKind, string> = {
  screen: 'Популярное за неделю',
  movie: 'Популярные фильмы за неделю',
  tv: 'Популярные сериалы за неделю',
  music: 'Популярные альбомы',
  book: 'Популярные книги',
  game: '',
  other: '',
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

export const SCORE_WORD = [
  'Без оценки', 'Кошмар', 'Очень плохо', 'Плохо', 'Так себе', 'Средне',
  'Неплохо', 'Хорошо', 'Отлично', 'Великолепно', 'Шедевр',
]

/** The button that saves a work for later. */
export const WANT: Record<Kind, string> = {
  movie: 'Хочу посмотреть',
  tv: 'Хочу посмотреть',
  music: 'Хочу послушать',
  book: 'Хочу прочитать',
  game: 'Хочу поиграть',
  other: 'Хочу попробовать',
}
/** What that button says afterwards, and the name of the place where such works are. */
export const WANTED = 'В планах'

/** What a person goes by. Not everyone on Telegram has a username. */
export const handleOf = (user: User) => (user.username ? `@${user.username}` : user.name)

const relative = new Intl.RelativeTimeFormat('ru', { numeric: 'auto', style: 'short' })

/** "5 мин. назад", "вчера", and a date once a week has passed. */
export function ago(at: number) {
  const minutes = Math.floor((Date.now() - at) / 60_000)
  if (minutes < 1) return 'только что'
  if (minutes < 60) return relative.format(-minutes, 'minute')
  if (minutes < 24 * 60) return relative.format(-Math.floor(minutes / 60), 'hour')
  const days = Math.floor(minutes / 60 / 24)
  if (days < 7) return relative.format(-days, 'day')
  const date = new Date(at)
  const thisYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString('ru', { day: 'numeric', month: 'short', year: thisYear ? undefined : 'numeric' })
}

const rules = new Intl.PluralRules('ru')
type Forms = [one: string, few: string, many: string]

export function plural(n: number, [one, few, many]: Forms) {
  const form = rules.select(n)
  return form === 'one' ? one : form === 'few' ? few : many
}

export const RATINGS: Forms = ['оценка', 'оценки', 'оценок']
export const COMMENTS: Forms = ['комментарий', 'комментария', 'комментариев']
export const LISTS: Forms = ['список', 'списка', 'списков']
export const FOLLOWERS: Forms = ['подписчик', 'подписчика', 'подписчиков']
export const ENTRIES: Forms = ['запись', 'записи', 'записей']
