import React, { ReactNode } from 'react';
import { View } from 'react-native';

interface FocusTransitionViewProps {
  children: ReactNode;
}

/**
 * Stable flex container for bottom-tab screens so GradientBackground
 * underneath shows through cleanly without opacity dips or native flashes.
 */
export const FocusTransitionView: React.FC<FocusTransitionViewProps> = ({ children }) => {
  return (
    <View style={{ flex: 1 }}>
      {children}
    </View>
  );
};
