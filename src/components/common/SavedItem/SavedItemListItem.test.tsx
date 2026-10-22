import React from 'react'
import '@testing-library/jest-dom'
import { fireEvent, render, screen } from '@testing-library/react'

import { AppThemeProvider, Box } from '#/common/style/theme'
import SavedItemListItem from '#/components/common/SavedItem/SavedItemListItem'
import SavedItemListItemLoading from '#/components/common/SavedItem/SavedItemListItemLoading'

const renderWithTheme = (ui: React.ReactElement) =>
  render(<AppThemeProvider>{ui}</AppThemeProvider>)

describe('SavedItemListItem', () => {
  it('composes title, identifier and independent status within the caller’s native link', () => {
    renderWithTheme(
      <SavedItemListItem
        title="Suvela, Rantatie 123"
        secondaryContent="ID: opaque-building-identifier"
        leadingIcon={<span>Building glyph</span>}
        status={{ content: 'Consumption details incomplete', icon: <span>Warning glyph</span>, color: '#7A3D2B' }}
        renderRoot={({ children, sx }) => (
          <Box component="a" href="#building-details" aria-label="Open Suvela building" sx={sx}>{children}</Box>
        )}
      />
    )
    const link = screen.getByRole('link', { name: 'Open Suvela building' })
    expect(link).toHaveAttribute('href', '#building-details')
    expect(link).toHaveTextContent('Suvela, Rantatie 123')
    expect(link).toHaveTextContent('ID: opaque-building-identifier')
    expect(link).toHaveTextContent('Consumption details incomplete')
    expect(link.querySelectorAll('a, button')).toHaveLength(0)
    expect(screen.getByText('Building glyph').parentElement).toHaveAttribute('aria-hidden', 'true')
  })

  it('omits the optional lines rather than reserving empty detail/status space', () => {
    const { container } = renderWithTheme(
      <SavedItemListItem title="Saved item" leadingIcon={null}
        renderRoot={({ children, sx }) => <Box component="a" href="#item" sx={sx}>{children}</Box>}
      />
    )
    expect(container.querySelector('[data-slot="saved-item-secondary"]')).toBeNull()
    expect(container.querySelector('[data-slot="saved-item-status"]')).toBeNull()
    expect(screen.getByRole('link')).toHaveAccessibleName('Saved item')
  })

  it('keeps highlighted and subdued rows activatable and composes caller sx arrays', () => {
    const onClick = jest.fn()
    renderWithTheme(
      <SavedItemListItem title="Building" leadingIcon={null} highlighted sx={[{ opacity: 0.7 }, { color: 'rgb(12, 34, 56)' }]}
        renderRoot={({ children, sx }) => <Box component="button" type="button" sx={sx} onClick={onClick}>{children}</Box>}
      />
    )
    const button = screen.getByRole('button', { name: 'Building' })
    expect(button).toBeEnabled()
    expect(button).not.toHaveAttribute('aria-selected')
    expect(button).toHaveStyle({ opacity: '0.7', color: 'rgb(12, 34, 56)' })
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('lets the caller explicitly disable its native button', () => {
    const onClick = jest.fn()
    renderWithTheme(
      <SavedItemListItem title="Building" leadingIcon={null}
        renderRoot={({ children, sx }) => <Box component="button" type="button" disabled sx={sx} onClick={onClick}>{children}</Box>}
      />
    )
    fireEvent.click(screen.getByRole('button'))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('keeps loading decorations out of the accessibility tree', () => {
    const { container } = renderWithTheme(<SavedItemListItemLoading />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0)
    expect(container).toHaveTextContent('')
  })
})
