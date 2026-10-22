import type { ReactElement, ReactNode } from 'react'

import { Box, toSxArray, type AppSxProps } from '#/common/style/theme'
import { CircleArrowRight } from '#/components/icons'

type Props = {
  title: ReactNode
  leadingIcon: ReactNode
  secondaryContent?: ReactNode
  status?: {
    content: ReactNode
    icon: ReactNode
    color: string
  } | null
  highlighted?: boolean
  sx?: AppSxProps
  // The consumer owns navigation, accessible naming, and native link/button semantics.
  renderRoot: (props: { children: ReactNode; sx: AppSxProps }) => ReactElement
}

const SavedItemListItem = ({
  title,
  leadingIcon,
  secondaryContent,
  status,
  highlighted = false,
  sx,
  renderRoot,
}: Props) =>
  renderRoot({
    sx: [
      {
        width: '100%',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '0.75rem',
        py: '0.75rem',
        color: '#111111',
        transition: 'color 160ms cubic-bezier(.2,0,.2,1)',
        '&:hover [data-slot="saved-item-arrow"]': {
          transform: 'translateX(1px)',
        },
        '&:focus-visible': {
          outline: '2px solid rgba(17,17,17,0.45)',
          outlineOffset: '3px',
          borderRadius: '0.5rem',
        },
      },
      ...(highlighted
        ? [{
            bgcolor: '#daeccb',
            borderRadius: '12px',
            boxShadow: '0px 1px 1px rgba(189,189,189,0.25)',
          }]
        : []),
      ...toSxArray(sx),
    ],
    children: (
      <>
        <Box
          data-slot="saved-item-content"
          sx={{
            display: 'grid',
            gridTemplateColumns: '0.8125rem minmax(0, 1fr)',
            columnGap: '0.875rem',
            rowGap: '0.3125rem',
            minWidth: 0,
            flex: 1,
          }}
        >
          <Box
            aria-hidden="true"
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '1rem',
              color: '#0D6044',
            }}
          >
            {leadingIcon}
          </Box>
          <Box
            component="span"
            data-slot="saved-item-title"
            sx={{
              fontSize: '0.625rem',
              fontWeight: 700,
              lineHeight: '1rem',
              letterSpacing: '0.1em',
              color: '#111111',
              textTransform: 'none',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </Box>
          {secondaryContent != null && (
            <Box
              component="span"
              data-slot="saved-item-secondary"
              sx={{
                gridColumn: 2,
                mt: '-0.25rem',
                fontSize: '0.625rem',
                fontWeight: 400,
                lineHeight: '1rem',
                letterSpacing: '0.1em',
                overflowWrap: 'anywhere',
              }}
            >
              {secondaryContent}
            </Box>
          )}
          {status && (
            <>
              <Box
                aria-hidden="true"
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '0.875rem',
                  color: status.color,
                }}
              >
                {status.icon}
              </Box>
              <Box
                component="span"
                data-slot="saved-item-status"
                sx={{
                  fontSize: '0.5rem',
                  fontWeight: 400,
                  lineHeight: '0.875rem',
                  letterSpacing: '0.12em',
                  color: status.color,
                  wordBreak: 'break-word',
                }}
              >
                {status.content}
              </Box>
            </>
          )}
        </Box>
        <Box
          data-slot="saved-item-arrow"
          aria-hidden="true"
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '1rem',
            flexShrink: 0,
            color: '#111111',
            transition: 'transform 160ms cubic-bezier(.2,0,.2,1)',
          }}
        >
          <CircleArrowRight
            sx={{ width: '1.0625rem', height: '1.0625rem', color: 'inherit' }}
          />
        </Box>
      </>
    ),
  })

export default SavedItemListItem
