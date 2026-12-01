import { useEffect } from 'react'
import { useCreationController } from '../CreationProvider'
import { RenovationsForm } from 'applets/energy/components/buildingCreation/RenovationsForm'
import { RENOVATIONS_PATHS, renovationsCompletion } from './model'

export const RenovationsRegistration = () => {
  const controller = useCreationController()
  useEffect(
    () =>
      controller?.registerSection({
        id: 'renovations',
        paths: RENOVATIONS_PATHS,
        available: true,
        validate: () => [],
        completion: renovationsCompletion,
        render: RenovationsForm,
      }),
    [controller]
  )
  return null
}
