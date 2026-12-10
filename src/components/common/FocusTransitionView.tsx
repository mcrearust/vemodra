import React, { ReactNode } from 'react';
import { View } from 'react-native';

interface FocusTransitionViewProps {
  children: ReactNode;
}

/**
 * Stable solid-background container for bottom-tab screens so switching tabs
 * swaps cleanly without post-commit opacity dips or brief native flashes.
 */
export const FocusTransitionView: React.FC<FocusTransitionViewProps> = ({ children }) => {
  return (
    <View style={{ flex: 1, backgroundColor: '#09080D' }}>
      {children}
    </View>
  );
};
