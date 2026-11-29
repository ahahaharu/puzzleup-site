import type { Subject, Tutor } from '@/content';
import { badgeNames, heroBadgeTitle, subjectsAndGrades } from '@/features/home/hero/hero-badge';

import { homeDescription, homeTitle } from './texts';

/** `tutors` – неушедшие, по порядку `order` (как в бейдже); `tagline` – подпись подвала. */
export function homeMetadata(
  tagline: string,
  subjects: readonly Subject[],
  tutors: readonly Pick<Tutor, 'name'>[],
): { title: string; description: string } {
  return {
    title: homeTitle(heroBadgeTitle(subjects, tutors.length)),
    description: homeDescription(tagline, subjectsAndGrades(subjects), badgeNames(tutors)),
  };
}

/** Подпись картинки главной – бейдж без имён. */
export function homeOgAlt(subjects: readonly Subject[], tutors: readonly Pick<Tutor, 'name'>[]) {
  return heroBadgeTitle(subjects, tutors.length);
}
