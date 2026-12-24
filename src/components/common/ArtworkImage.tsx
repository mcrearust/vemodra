import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, ImageProps, ImageSourcePropType } from 'react-native';
import { hdArtworkUrl } from '../../utils/artwork';

export { hdArtworkUrl };

/**
 * React Native `Image` wrapper that upgrades YouTube / YouTube Music artwork to
 * highest resolution, steps down gracefully (`maxresdefault` -> `sddefault` ->
 * `hqdefault` -> original URL) on 404, and forwards `alt` to accessibility props.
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

function buildCandidates(originalUri?: string): string[] {
  if (!originalUri) return [];
  const list: string[] = [];
  const push = (uri?: string) => {
    if (uri && !list.includes(uri)) list.push(uri);
  };

  const hd = hdArtworkUrl(originalUri);
  push(hd);
  if (hd && hd.includes('maxresdefault')) {
    push(hd.replace('maxresdefault', 'sddefault'));
    push(hd.replace('maxresdefault', 'hqdefault'));
  }
  push(originalUri);
  return list;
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
  const candidates = useMemo(() => buildCandidates(originalUri), [originalUri]);
  const [candidateIndex, setCandidateIndex] = useState(0);

  useEffect(() => {
    setCandidateIndex(0);
  }, [originalUri]);

  const displayUri = candidates[candidateIndex] ?? originalUri;

  const handleError = useCallback<NonNullable<ImageProps['onError']>>(
    (event) => {
      if (candidateIndex < candidates.length - 1) {
        setCandidateIndex((prev) => prev + 1);
        return;
      }
      onError?.(event);
    },
    [candidateIndex, candidates.length, onError]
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
