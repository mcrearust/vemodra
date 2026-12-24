import React, { useCallback, useMemo, useState } from 'react';
import { Image, ImageProps, ImageSourcePropType } from 'react-native';
import { hdArtworkUrl } from '../../utils/artwork';

export { hdArtworkUrl };

/**
 * React Native `Image` wrapper that upgrades YouTube artwork to its highest
 * available resolution, gracefully falls back when HD fails, and forwards
 * `alt` cleanly to accessibility props.
 */
type AnySource = ImageSourcePropType | null | undefined;

function toUri(source: AnySource): string | undefined {
  if (!source || typeof source === 'number') return undefined;
  if (Array.isArray(source)) {
    for (const entry of source) {
      const uri = toUri(entry as AnySource);
      if (uri) return uri;
    }
    return undefined;
  }
  const uri = (source as { uri?: unknown }).uri;
  return typeof uri === 'string' ? uri : undefined;
}

export default function ArtworkImage({
  source,
  onError,
  alt,
  accessible,
  accessibilityLabel,
  ...rest
}: ImageProps) {
  const originalUri = useMemo(() => toUri(source), [source]);
  const hdUri = useMemo(() => hdArtworkUrl(originalUri), [originalUri]);
  const fallbackUri = useMemo(() => {
    if (!originalUri) return undefined;
    return originalUri.includes('maxresdefault')
      ? originalUri.replace('maxresdefault', 'hqdefault')
      : originalUri;
  }, [originalUri]);

  const [failedHdUri, setFailedHdUri] = useState<string | null>(null);

  const displayUri = useMemo(() => {
    if (!originalUri) return undefined;
    const failed = failedHdUri === hdUri;

    if (hdUri && hdUri !== originalUri) {
      return failed ? fallbackUri : hdUri;
    }

    if (hdUri && hdUri === originalUri && failed && fallbackUri) {
      return fallbackUri;
    }

    return originalUri;
  }, [failedHdUri, fallbackUri, hdUri, originalUri]);

  const isShowingHd = Boolean(
    displayUri && hdUri && displayUri === hdUri && fallbackUri !== displayUri
  );

  const handleError = useCallback<NonNullable<ImageProps['onError']>>(
    (event) => {
      if (isShowingHd && hdUri) {
        setFailedHdUri(hdUri);
        return;
      }
      onError?.(event);
    },
    [hdUri, isShowingHd, onError]
  );

  const resolvedSource: AnySource = displayUri
    ? {
        ...(source && typeof source === 'object' && !Array.isArray(source)
          ? (source as object)
          : {}),
        uri: displayUri,
      }
    : source;

  const isDecorative = alt === '';
  const resolvedAccessible = accessible ?? (isDecorative ? false : Boolean(alt || accessibilityLabel));
  const resolvedLabel = accessibilityLabel ?? (isDecorative ? undefined : alt);

  return (
    <Image
      {...rest}
      alt={alt}
      accessible={resolvedAccessible}
      accessibilityLabel={resolvedLabel}
      source={resolvedSource as ImageSourcePropType}
      onError={handleError}
    />
  );
}
