import { router } from 'expo-router';

/** Szczegóły pobytu: na komputerze w panelu obok kalendarza, na telefonie na osobnym ekranie. */
export const openStay = (id: string, wide: boolean) =>
  wide ? router.dismissTo({ pathname: '/', params: { pobyt: id } }) : router.push(`/pobyt/${id}`);
export const openTodo = (ownerId: string) => router.push(`/uzupelnij/${ownerId}`);
