import React from 'react';
import { useRouter } from 'expo-router';
import { IconButton } from '@/components/mase-ui';

export function CareBackButton() {
  const router = useRouter();
  return <IconButton icon="arrow-left" label="Back to home" onPress={() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }} />;
}
