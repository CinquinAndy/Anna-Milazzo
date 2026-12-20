'use client'

import type { ComponentPropsWithoutRef, MouseEvent } from 'react'

/**
 * An `<img>` that does not offer itself for saving.
 *
 * Anna asked that her photo not be downloadable. A browser cannot be stopped from saving
 * an image it has displayed: the file sits at a public URL in the page, and a screenshot
 * always works. What can be removed is every casual route, which is what nearly everyone
 * would use: the right-click menu with its "Save image as", dragging the photo onto the
 * desktop, and the long press on a phone that offers "Save to Photos".
 *
 * The drag and the long press are refused by the markup and the styles, so they hold before
 * React has hydrated and with JavaScript off. Only the right-click needs a handler.
 */
export function ProtectedImage({ className, ...props }: Omit<ComponentPropsWithoutRef<'img'>, 'draggable'>) {
	return (
		// biome-ignore lint/a11y/useAltText: `alt` arrives in the spread props and is required by the caller's type.
		// biome-ignore lint/performance/noImgElement: Anna's upload, served from the bucket's own domain, as in Portrait.
		<img
			{...props}
			draggable={false}
			data-protected
			onContextMenu={(event: MouseEvent<HTMLImageElement>) => event.preventDefault()}
			className={`select-none [-webkit-touch-callout:none] [-webkit-user-drag:none] ${className ?? ''}`}
		/>
	)
}
