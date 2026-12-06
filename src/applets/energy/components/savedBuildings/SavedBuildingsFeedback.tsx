import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import { useTranslate } from '@tolgee/react'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'
import type { useSavedBuildingsList } from 'applets/energy/common/savedBuildings/queries'

export const SavedCopy = ({ name }: { name: string }) => (
  <TText ns="energiakartta" keyName={`saved_buildings.${name}`} />
)
export const SavedCount = ({
  read,
}: {
  read: ReturnType<typeof useSavedBuildingsList>
}) =>
  read.hasLoaded && read.items.length > 0 ? (
    <Box component="p" role="status" sx={{ my: 2 }}>
      <TText
        ns="energiakartta"
        keyName={`saved_buildings.count.${read.hasNextPage ? 'loaded' : 'complete'}`}
        params={{ count: read.items.length }}
      />
    </Box>
  ) : null

export const SavedBuildingsFeedback = ({
  read,
}: {
  read: ReturnType<typeof useSavedBuildingsList>
}) => {
  const { t } = useTranslate('energiakartta')
  const error = read.error instanceof SavedBuildingError ? read.error : null
  return (
    <>
      {!read.configured ? (
        <Box role="alert">
          <TText
            ns="energiakartta"
            keyName="saved_building.error.configuration"
          />
        </Box>
      ) : null}
      {read.items.length === 0 && (
        <Box role="status">
          {read.isLoading ? (
            <TText ns="energiakartta" keyName="saved_building.loading" />
          ) : read.hasLoaded && !read.isFetching && !read.error ? (
            <Box component="p">
              <SavedCopy name="empty" />
            </Box>
          ) : null}
        </Box>
      )}
      {read.error && (
        <Box role="alert" sx={{ my: 2 }}>
          <TText
            ns="energiakartta"
            keyName={`saved_building.error.${error?.kind ?? 'network'}`}
          />
          {read.hasLoaded && (
            <Box component="p">
              <SavedCopy name="retained" />
            </Box>
          )}
          <Button
            disabled={read.isFetching}
            onClick={() =>
              void (read.isFetchNextPageError &&
              error?.kind !== 'invalid-request'
                ? read.fetchNextPage()
                : read.refresh())
            }
            aria-label={t('saved_building.retry')}
          >
            <TText ns="energiakartta" keyName="saved_building.retry" />
          </Button>
          {error?.kind === 'invalid-request' && (
            <Box component="p">
              <SavedCopy name="restart" />
            </Box>
          )}
        </Box>
      )}
    </>
  )
}
