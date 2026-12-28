import type { Metadata } from 'next';
import FoodPageShell from '@/app/components/food/FoodPageShell';

export const metadata: Metadata = {
  title: '동작구 먹을 곳 지도',
  description: '서울 동작구의 음식점과 카페를 지도와 목록으로 찾아보세요.',
};

export default function FoodPage() {
  return <FoodPageShell />;
}
