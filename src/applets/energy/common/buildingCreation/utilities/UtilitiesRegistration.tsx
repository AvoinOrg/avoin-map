import { useEffect } from 'react'
import { useCreationController } from '../CreationProvider'
import { UtilitiesForm } from 'applets/energy/components/buildingCreation/UtilitiesForm'
import { UTILITIES_PATHS } from './model'

export const UtilitiesRegistration = () => {
  const controller = useCreationController()
  useEffect(
    () =>
      controller?.registerSection({
        id: 'utilities',
        paths: UTILITIES_PATHS,
        available: true,
        validate: () => [],
        render: UtilitiesForm,
      }),
    [controller]
  )
  return null
}
