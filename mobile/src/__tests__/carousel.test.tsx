import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Carousel } from '@/components/carousel';
import { FeatureSlides } from '@/components/feature-slides';
import { Showcase } from '@/components/showcase';
import { Features, Platforms } from '@/constants/content';

const ITEMS = ['Pierwszy', 'Drugi', 'Trzeci'];

const renderCarousel = () =>
  render(
    <Carousel
      title="Slajdy"
      items={ITEMS}
      keyOf={(item) => item}
      labelOf={(item) => item}
      renderSlide={(item) => <Text>{item}</Text>}
    />,
  );

const shown = () => screen.getAllByRole('button', { selected: true }).map((dot) => dot.props.accessibilityLabel);
const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('the slides change on their own every few seconds and wrap around', async () => {
  await renderCarousel();
  expect(shown()).toEqual(['Slajd 1: Pierwszy']);

  await wait(6900);
  expect(shown()).toEqual(['Slajd 1: Pierwszy']);
  await wait(100);
  expect(shown()).toEqual(['Slajd 2: Drugi']);
  await wait(7000);
  await wait(7000);
  expect(shown()).toEqual(['Slajd 1: Pierwszy']);
});

test('arrows and dots change the slide by hand and the timer starts over', async () => {
  await renderCarousel();

  await fireEvent.press(screen.getByRole('button', { name: 'Poprzedni slajd' }));
  expect(shown()).toEqual(['Slajd 3: Trzeci']);
  await fireEvent.press(screen.getByRole('button', { name: 'Następny slajd' }));
  expect(shown()).toEqual(['Slajd 1: Pierwszy']);
  await wait(5000);
  await fireEvent.press(screen.getByRole('button', { name: 'Slajd 3: Trzeci' }));
  await wait(5000);
  expect(shown()).toEqual(['Slajd 3: Trzeci']);
});

test('only the slide on the stage is read out', async () => {
  await renderCarousel();
  expect(screen.getByText('Pierwszy')).toBeTruthy();
  expect(screen.queryByText('Drugi')).toBeNull();
  expect(screen.getByText('Drugi', { includeHiddenElements: true })).toBeTruthy();
});

test('the home page sections show benefits and shop systems as slides', async () => {
  const features = Features.filter((feature) => feature.homeSlide !== false);
  await render(
    <>
      <FeatureSlides features={features} title="Co dostajesz w każdym sklepie" />
      <Showcase title="Wybierz system sklepu" text="Opis" items={Platforms} />
    </>,
  );

  expect(screen.getByText(features[0].title)).toBeTruthy();
  expect(screen.getByText(Platforms[0].name)).toBeTruthy();
  expect(screen.getByRole('button', { name: `Slajd ${features.length}: ${features.at(-1)!.title}` })).toBeTruthy();
  expect(screen.getByRole('button', { name: `Slajd 2: ${Platforms[1].name}` })).toBeTruthy();
});
