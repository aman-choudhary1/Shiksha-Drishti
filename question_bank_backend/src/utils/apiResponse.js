/**
 * Consistent API Response Helper
 */
class ApiResponse {
  static success(res, data = {}, message = 'Operation successful', statusCode = 200) {
    return res.status(statusCode).json({
      success: true,
      message,
      data,
    });
  }

  static error(res, message = 'An error occurred', statusCode = 500, errors = null) {
    const payload = {
      success: false,
      message,
    };
    if (errors !== null) {
      payload.errors = errors;
    }
    return res.status(statusCode).json(payload);
  }

  static paginated(res, items = [], pagination = {}, message = 'Data retrieved successfully') {
    return res.status(200).json({
      success: true,
      message,
      data: items,
      pagination: {
        page: pagination.page || 1,
        limit: pagination.limit || 20,
        total: pagination.total || items.length,
        totalPages: Math.ceil((pagination.total || items.length) / (pagination.limit || 20)),
      },
    });
  }
}

module.exports = ApiResponse;
