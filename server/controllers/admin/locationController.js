import { createGetHandler, createPostHandler, createDeleteHandler, createPutHandler } from '../../lib/crudController.js'
import {
  fetchAllLocations,
  createLocation as createLocationService,
  deleteLocation as deleteLocationService,
  updateLocation as updateLocationService
} from '../../services/admin/locationService.js'

export const getLocations = createGetHandler(fetchAllLocations)

export const createLocation = createPostHandler({
  serviceCreateFn: createLocationService,
  bodyKey: 'locationName'
})

export const deleteLocation = createDeleteHandler({
  serviceDeleteFn: deleteLocationService
})

export const putLocation = createPutHandler({
  serviceUpdateFn: updateLocationService,
  bodyKey: 'location_name'
})
